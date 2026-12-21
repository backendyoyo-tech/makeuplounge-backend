import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/common/logger.js";
import { loadEnvironment } from "../src/config/environment.js";
import { createDatabase } from "../src/database/client.js";
import { createEnquiryRepository } from "../src/modules/enquiries/repository.js";
import { createSubmitEnquiry } from "../src/modules/enquiries/service.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const reviewerUrl = process.env.TEST_ENQUIRY_REVIEW_DATABASE_URL;
if (!databaseUrl || !reviewerUrl) {
  throw new Error("Set TEST_DATABASE_URL and TEST_ENQUIRY_REVIEW_DATABASE_URL for the migrated test database.");
}

const config = loadEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  DB_TIMEOUT_MS: "1000",
});
const logger = createLogger("silent");
const database = createDatabase(config, logger);
const reviewer = createDatabase({ ...config, DATABASE_URL: reviewerUrl }, logger);
const enquiryRepository = createEnquiryRepository(reviewer.client);

afterAll(async () => {
  await Promise.all([database.disconnect(), reviewer.disconnect()]);
});

function appForDatabase(connection: typeof database) {
  return createApp({
    config, logger,
    checkReadiness: connection.checkReadiness,
    submitEnquiry: createSubmitEnquiry(createEnquiryRepository(connection.client)),
  });
}

describe("PostgreSQL readiness integration", () => {
  it("serves readiness using the migrated schema and real Prisma connection", async () => {
    const app = appForDatabase(database);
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
      const app = appForDatabase(unreachable);
      const response = await request(app).get("/health/ready").expect(503);
      expect(response.body).toEqual({ status: "unavailable" });
      await request(app).get("/health/live").expect(200);
    } finally {
      await unreachable.disconnect();
    }
  });
});

describe("PostgreSQL enquiry integration", () => {
  it("records source attribution and gives concurrent retries one receipt", async () => {
    const app = appForDatabase(database);
    const endpoint = "/api/v1/appointment-enquiries";
    const key = randomUUID();
    const payload = {
      name: "Integration Customer",
      email: "integration@example.com",
      sourcePage: "bridal-groom",
      serviceSlug: "bridal-" + key,
      message: "Please contact me about wedding makeup.",
    };
    const [first, second] = await Promise.all([
      request(app).post(endpoint).set("Idempotency-Key", key).send(payload),
      request(app).post(endpoint).set("Idempotency-Key", key).send(payload),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body).toEqual({ data: { id: expect.any(String) } });
    expect(second.body).toEqual(first.body);
    await request(app).post(endpoint).set("Idempotency-Key", key)
      .send({ ...payload, sourcePage: "home" })
      .expect(409);

    const matches = (await enquiryRepository.list(25)).filter(
      (row) => row.serviceSlug === payload.serviceSlug,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ ...payload, id: first.body.data.id });
    await expect(database.client.appointmentEnquiry.findMany({ select: { email: true } })).rejects.toThrow();
  });

  it("rejects records without contact details and preserves distinct submissions", async () => {
    const app = appForDatabase(database);
    const payload = { name: "Integration Customer", phone: "+1 202 555 0100", sourcePage: "contact" };
    await expect(database.client.appointmentEnquiry.createMany({
      data: {
        id: randomUUID(),
        submissionKey: randomUUID(),
        requestFingerprint: "0".repeat(64),
        name: payload.name,
        sourcePage: payload.sourcePage,
      },
    })).rejects.toThrow();

    const first = await request(app).post("/api/v1/appointment-enquiries")
      .set("Idempotency-Key", randomUUID()).send(payload).expect(201);
    const second = await request(app).post("/api/v1/appointment-enquiries")
      .set("Idempotency-Key", randomUUID()).send(payload).expect(201);
    expect(second.body.data.id).not.toBe(first.body.data.id);
    const page = await enquiryRepository.list(1);
    const latest = page[0];
    expect(latest).toBeDefined();
    const next = await enquiryRepository.list(1, latest?.id);
    expect(next[0]?.id).not.toBe(latest?.id);
    expect(next).toHaveLength(1);
  });
});
