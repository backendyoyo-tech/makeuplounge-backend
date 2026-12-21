import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/common/logger.js";
import { loadEnvironment } from "../src/config/environment.js";
import { createDatabase } from "../src/database/client.js";
import { createCatalogueRepository } from "../src/modules/catalogue/repository.js";
import { createListPublicServices } from "../src/modules/catalogue/service.js";
import { createEnquiryRepository } from "../src/modules/enquiries/repository.js";
import { createSubmitEnquiry } from "../src/modules/enquiries/service.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const reviewerUrl = process.env.TEST_ENQUIRY_REVIEW_DATABASE_URL;
const editorUrl = process.env.TEST_CATALOGUE_WRITE_DATABASE_URL;
if (!databaseUrl || !reviewerUrl || !editorUrl) {
  throw new Error("Set TEST_DATABASE_URL, TEST_ENQUIRY_REVIEW_DATABASE_URL and TEST_CATALOGUE_WRITE_DATABASE_URL for the migrated test database.");
}

const config = loadEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  DB_TIMEOUT_MS: "1000",
});
const logger = createLogger("silent");
const database = createDatabase(config, logger);
const reviewer = createDatabase({ ...config, DATABASE_URL: reviewerUrl }, logger);
const editor = createDatabase({ ...config, DATABASE_URL: editorUrl }, logger);
const enquiryRepository = createEnquiryRepository(reviewer.client);
const catalogueEditor = createCatalogueRepository(editor.client);

afterAll(async () => {
  await Promise.all([database.disconnect(), reviewer.disconnect(), editor.disconnect()]);
});

function appForDatabase(connection: typeof database) {
  const catalogue = createCatalogueRepository(connection.client);
  return createApp({
    config, logger,
    checkReadiness: connection.checkReadiness,
    listServices: createListPublicServices(catalogue),
    submitEnquiry: createSubmitEnquiry(createEnquiryRepository(connection.client), catalogue.findPublishedId),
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
    const service = {
      slug: payload.serviceSlug,
      name: "Wedding Makeup Test",
      description: "A published service for a test enquiry.",
      published: true,
    };
    await catalogueEditor.save(service);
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
    expect(matches[0]).toMatchObject({ ...payload, id: first.body.data.id, service: { name: service.name } });

    await catalogueEditor.save({ ...service, published: false });
    await request(app).post(endpoint).set("Idempotency-Key", key)
      .send(payload).expect(200, first.body);
    const unpublished = await request(app).post(endpoint).set("Idempotency-Key", randomUUID())
      .send(payload).expect(422);
    expect(unpublished.body.code).toBe("service_unavailable");
    const unknown = await request(app).post(endpoint).set("Idempotency-Key", randomUUID())
      .send({ ...payload, serviceSlug: "unknown-" + randomUUID() }).expect(422);
    expect(unknown.body.code).toBe("service_unavailable");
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

describe("PostgreSQL service catalogue", () => {
  it("shows published services with optional prices and supports stable pagination", async () => {
    const marker = "catalogue-" + randomUUID();
    const description = "Catalogue search marker " + marker;
    const examples = [
      { slug: marker + "-a", name: "Bridal Makeup %", description, published: true, price: { amount: "125.50", currency: "USD" } },
      { slug: marker + "-b", name: "Party Makeup", description, published: true },
      { slug: marker + "-c", name: "Consultation", description, published: true, price: { amount: "0", currency: "USD" } },
      { slug: marker + "-d", name: "Draft Makeup", description, published: false, price: { amount: "89", currency: "USD" } },
    ] as const;
    for (const service of examples) {
      await catalogueEditor.save(service);
    }

    const app = appForDatabase(database);
    const pageOne = await request(app).get("/api/v1/services")
      .query({ q: marker.toUpperCase(), limit: 2 }).expect(200);
    expect(pageOne.body).toEqual({
      data: [
        { slug: examples[0].slug, name: examples[0].name, description, price: { amount: "125.5", currency: "USD" } },
        { slug: examples[1].slug, name: examples[1].name, description },
      ],
      page: { nextCursor: examples[1].slug },
    });
    const pageTwo = await request(app).get("/api/v1/services")
      .query({ q: marker, limit: 2, after: pageOne.body.page.nextCursor }).expect(200);
    expect(pageTwo.body).toEqual({
      data: [{ slug: examples[2].slug, name: examples[2].name, description, price: { amount: "0", currency: "USD" } }],
      page: { nextCursor: null },
    });
    const literal = await request(app).get("/api/v1/services").query({ q: "%" }).expect(200);
    expect(literal.body.data.map((service: { slug: string }) => service.slug)).toContain(examples[0].slug);
    expect(literal.body.data.map((service: { slug: string }) => service.slug)).not.toContain(examples[1].slug);

    await catalogueEditor.save({
      slug: examples[0].slug, name: "Bridal Makeup Updated", description, published: true,
    });
    const updated = await request(app).get("/api/v1/services").query({ q: marker }).expect(200);
    expect(updated.body.data[0]).toEqual({ slug: examples[0].slug, name: "Bridal Makeup Updated", description });
    expect(updated.body.data).toHaveLength(3);
  });

  it("rejects incomplete prices at the database layer and keeps public credentials read-only", async () => {
    const slug = "invalid-price-" + randomUUID();
    await expect(editor.client.catalogueService.create({
      data: { id: randomUUID(), slug, name: "Test", description: "Test description", priceCurrency: "USD" },
    })).rejects.toThrow();

    const service = { slug, name: "Test", description: "Test description", published: false };
    await catalogueEditor.save(service);
    await expect(database.client.catalogueService.update({
      where: { slug },
      data: { published: true },
    })).rejects.toThrow();
    await expect(editor.client.catalogueService.findUnique({
      where: { slug },
      select: { published: true },
    })).resolves.toEqual({ published: false });
  });
});
