import { PrismaPg } from "@prisma/adapter-pg";
import type { Logger } from "pino";
import type { Environment } from "../config/environment.js";
import { PrismaClient } from "../generated/prisma/client.js";

type DatabaseConfig = Pick<Environment, "DATABASE_URL" | "DB_POOL_MAX" | "DB_TIMEOUT_MS">;

export function createDatabase(config: DatabaseConfig, logger: Logger) {
  const adapter = new PrismaPg(
    {
      connectionString: config.DATABASE_URL,
      max: config.DB_POOL_MAX,
      connectionTimeoutMillis: config.DB_TIMEOUT_MS,
      statement_timeout: config.DB_TIMEOUT_MS,
      query_timeout: config.DB_TIMEOUT_MS,
    },
    {
      schema: "makeuplounge",
      onPoolError: () => logger.warn("PostgreSQL pool connection error"),
    },
  );
  const client = new PrismaClient({ adapter });
  let pendingReadiness: Promise<boolean> | undefined;

  function checkReadiness(): Promise<boolean> {
    pendingReadiness ??= client.$queryRaw<{ ready: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_namespace
        WHERE nspname = 'makeuplounge' AND pg_catalog.has_schema_privilege(oid, 'USAGE')
      ) AS ready
    `
      .then((rows) => rows[0]?.ready === true)
      .catch(() => {
        logger.warn("PostgreSQL readiness query failed");
        return false;
      })
      .finally(() => {
        pendingReadiness = undefined;
      });

    return pendingReadiness;
  }

  return {
    checkReadiness,
    disconnect: () => client.$disconnect(),
  };
}
