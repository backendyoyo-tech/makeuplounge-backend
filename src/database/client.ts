import { PrismaPg } from "@prisma/adapter-pg";
import type { Logger } from "pino";
import type { Environment } from "../config/environment.js";
import { PrismaClient } from "../generated/prisma/client.js";

type DatabaseConfig = Pick<Environment, "DATABASE_URL" | "DB_POOL_MAX" | "DB_TIMEOUT_MS">;

export function createDatabase(config: DatabaseConfig, logger: Logger) {
  const adapter = new PrismaPg(
    {
      connectionString: config.DATABASE_URL,
      enableChannelBinding: new URL(config.DATABASE_URL).searchParams.get("channel_binding") === "require",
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
      ) AND COALESCE(
        pg_catalog.has_table_privilege(relation, 'INSERT')
        AND pg_catalog.has_column_privilege(relation, 'id', 'SELECT')
        AND pg_catalog.has_column_privilege(relation, 'submission_key', 'SELECT')
        AND pg_catalog.has_column_privilege(relation, 'request_fingerprint', 'SELECT'),
        false
      ) AND COALESCE(pg_catalog.has_table_privilege(catalogue_relation, 'SELECT'), false)
        AND COALESCE(
          pg_catalog.has_column_privilege(page_relation, 'page_key', 'SELECT')
          AND pg_catalog.has_column_privilege(page_relation, 'published_content', 'SELECT')
          AND pg_catalog.has_column_privilege(page_relation, 'published_at', 'SELECT'),
          false
        )
        AND COALESCE(
          pg_catalog.has_table_privilege(media_relation, 'SELECT')
          AND pg_catalog.has_table_privilege(page_media_relation, 'SELECT')
          AND pg_catalog.has_table_privilege(contact_relation, 'INSERT')
          AND pg_catalog.has_column_privilege(contact_relation, 'id', 'SELECT')
          AND pg_catalog.has_column_privilege(contact_relation, 'submission_key', 'SELECT')
          AND pg_catalog.has_column_privilege(contact_relation, 'request_fingerprint', 'SELECT'),
          false
        ) AS ready
      FROM (
        SELECT pg_catalog.to_regclass('makeuplounge.appointment_enquiries') AS relation,
               pg_catalog.to_regclass('makeuplounge.catalogue_services') AS catalogue_relation,
               pg_catalog.to_regclass('makeuplounge.site_pages') AS page_relation,
               pg_catalog.to_regclass('makeuplounge.site_media') AS media_relation,
               pg_catalog.to_regclass('makeuplounge.site_page_media') AS page_media_relation,
               pg_catalog.to_regclass('makeuplounge.contact_queries') AS contact_relation
      ) AS target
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
    client,
    checkReadiness,
    disconnect: () => client.$disconnect(),
  };
}
