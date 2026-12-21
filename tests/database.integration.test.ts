import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/common/logger.js";
import { loadEnvironment } from "../src/config/environment.js";
import { createDatabase } from "../src/database/client.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set TEST_DATABASE_URL to the dedicated, migrated PostgreSQL test database.");
}

const config = loadEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  DB_TIMEOUT_MS: "1000",
});
const logger = createLogger("silent");
const database = createDatabase(config, logger);

afterAll(async () => {
  await database.disconnect();
});

describe("PostgreSQL readiness integration", () => {
  it("serves readiness using the migrated schema and real Prisma connection", async () => {
    const app = createApp({ config, logger, checkReadiness: database.checkReadiness });
    await request(app).get("/health/ready").expect(200, { status: "ok" });
  });

  it("reports unavailable when PostgreSQL rejects the connection", async () => {
    const missingDatabaseUrl = new URL(config.DATABASE_URL);
    missingDatabaseUrl.pathname = "/makeuplounge_database_does_not_exist";
    const unreachable = createDatabase({
      ...config,
      DATABASE_URL: missingDatabaseUrl.href,
    }, logger);

    try {
      const app = createApp({ config, logger, checkReadiness: unreachable.checkReadiness });
      const response = await request(app).get("/health/ready").expect(503);
      expect(response.body).toEqual({ status: "unavailable" });
      await request(app).get("/health/live").expect(200);
    } finally {
      await unreachable.disconnect();
    }
  });
});
