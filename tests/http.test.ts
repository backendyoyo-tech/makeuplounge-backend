import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Router } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/common/logger.js";
import { loadEnvironment } from "../src/config/environment.js";
import type { ListPublicServices } from "../src/modules/catalogue/service.js";
import { enquirySourcePages } from "../src/modules/enquiries/schema.js";
import type { SubmitEnquiry } from "../src/modules/enquiries/service.js";

const endpoint = "/api/v1/appointment-enquiries";
const contact = { name: "Test Customer", email: "customer@example.com", sourcePage: "home" };

function appForTest(
  overrides: NodeJS.ProcessEnv = {},
  checkReadiness = async () => true,
  submitEnquiry: SubmitEnquiry = async () => { throw new Error("Unexpected enquiry submission"); },
  listServices: ListPublicServices = async () => { throw new Error("Unexpected catalogue query"); },
  admin?: Router,
) {
  return createApp({
    config: loadEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://runtime@localhost/makeuplounge_test",
      ...overrides,
    }),
    logger: createLogger("silent"),
    checkReadiness,
    submitEnquiry,
    listServices,
    ...(admin ? { admin } : {}),
  });
}

describe("foundation HTTP endpoints", () => {
  it("answers liveness without accessing PostgreSQL", async () => {
    const checkReadiness = vi.fn(async () => false);
    const response = await request(appForTest({}, checkReadiness)).get("/health/live");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(checkReadiness).not.toHaveBeenCalled();
  });

  it("reports the real dependency status supplied to readiness", async () => {
    const checkReadiness = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const app = appForTest({}, checkReadiness);

    await request(app).get("/health/ready").expect(503, { status: "unavailable" });
    await request(app).get("/health/ready").expect(200, { status: "ok" });
    expect(checkReadiness).toHaveBeenCalledTimes(2);
  });

  it("rejects query parameters before calling readiness", async () => {
    const checkReadiness = vi.fn(async () => true);
    const response = await request(appForTest({}, checkReadiness))
      .get("/health/ready?include=database-details")
      .expect(400)
      .expect("Content-Type", /application\/problem\+json/);

    expect(response.body).toMatchObject({
      code: "invalid_query",
      requestId: response.headers["x-request-id"],
    });
    expect(checkReadiness).not.toHaveBeenCalled();
  });

  it("returns safe errors for unknown routes and unexpected failures", async () => {
    const app = appForTest({}, async () => { throw new Error("private database detail"); });
    const unknown = await request(app).get("/api/v1/customers").expect(404);
    const failure = await request(app).get("/health/ready").expect(500);

    expect(unknown.body.code).toBe("route_not_found");
    expect(failure.body.code).toBe("internal_error");
    expect(failure.text).not.toContain("private database detail");
  });

  it("allows only configured browser origins to read cross-origin responses", async () => {
    const allowedOrigin = "https://console.example.com";
    const app = appForTest({ CORS_ORIGINS: allowedOrigin });

    await request(app).get("/health/live")
      .set("Origin", allowedOrigin)
      .expect("Access-Control-Allow-Origin", allowedOrigin);

    const unlisted = await request(app).get("/health/live")
      .set("Origin", "https://other.example.com")
      .expect(200);
    expect(unlisted.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("keeps documentation private by default and serves it when enabled", async () => {
    const off = appForTest();
    await request(off).get("/docs/").expect(404);
    await request(off).get("/openapi.json").expect(404);

    const on = appForTest({ ENABLE_API_DOCS: "true" });
    const specification = await request(on).get("/openapi.json").expect(200);
    const exportedSpecification = readFileSync(new URL("../docs/openapi.json", import.meta.url), "utf8");
    expect(specification.body).toEqual(JSON.parse(exportedSpecification));
    expect(specification.body.openapi).toBe("3.1.0");
    expect(specification.body.paths["/health/ready"].get.responses).toHaveProperty("503");
    expect(specification.body.paths[endpoint].post.responses).toHaveProperty("201");
    expect(specification.body.paths["/api/v1/services"].get.responses).toHaveProperty("200");
    expect(specification.body.paths["/api/v1/admin/pages/{page}"].put.security).toHaveLength(2);
    expect(specification.body.components.schemas.PublishedWebsitePage.properties.data.oneOf).toHaveLength(6);
    expect(specification.body.components.schemas.Problem.properties).toHaveProperty("errors");
    const ui = await request(on).get("/docs/").expect(200);
    expect(ui.text).toContain("Swagger UI");
    const init = await request(on).get("/docs/swagger-ui-init.js").expect(200);
    expect(init.text).toContain("/openapi.json");
  });

  it("limits general traffic per client and keeps infrastructure probes available", async () => {
    const app = appForTest({ RATE_LIMIT_MAX_REQUESTS: "1" });

    await request(app).get("/unknown").expect(404);
    const limited = await request(app).get("/unknown").expect(429).expect("Retry-After", /\d+/);
    expect(limited.body.code).toBe("rate_limited");
    await request(app).get("/health/live").expect(200);
  });
});

describe("separate admin frontend", () => {
  const adminOrigin = "http://127.0.0.1:5173";
  const websiteOrigin = "http://127.0.0.1:4173";
  function setup() {
    const routes = Router();
    routes.get("/status", (_request, response) => { response.json({ ok: true }); });
    return appForTest({ ADMIN_ORIGIN: adminOrigin, CORS_ORIGINS: websiteOrigin }, undefined, undefined, undefined, routes);
  }

  it("keeps administrative APIs available and leaves the bundled UI unmounted", async () => {
    const app = setup();
    await request(app).get("/admin/").expect(404);
    await request(app).get("/admin/admin.js").expect(404);
    await request(app).get("/api/v1/admin/status").expect(200, { ok: true });
  });

  it("accepts a credentialed admin preflight only from the configured frontend", async () => {
    const app = setup();
    const preflight = (origin: string) => request(app).options("/api/v1/admin/pages/home")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "PUT")
      .set("Access-Control-Request-Headers", "content-type, x-csrf-token");

    await preflight(adminOrigin)
      .expect(204).expect("Access-Control-Allow-Origin", adminOrigin)
      .expect("Access-Control-Allow-Credentials", "true")
      .expect("Access-Control-Allow-Headers", /X-CSRF-Token/i)
      .expect("Access-Control-Allow-Methods", /PUT/);

    const denied = await preflight(websiteOrigin).expect(404);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    expect(denied.headers["access-control-allow-credentials"]).toBeUndefined();
    const publicResponse = await request(app).get("/health/live").set("Origin", websiteOrigin).expect(200);
    expect(publicResponse.headers["access-control-allow-origin"]).toBe(websiteOrigin);
    expect(publicResponse.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});

describe("public appointment enquiries", () => {
  it("returns issue paths while preserving the existing problem code", async () => {
    const response = await request(appForTest()).post(endpoint)
      .set("Idempotency-Key", randomUUID())
      .send({ name: "", sourcePage: "gallery", serviceVariant: "hd" })
      .expect(422);
    expect(response.body).toMatchObject({
      code: "invalid_enquiry",
      errors: expect.arrayContaining([
        expect.objectContaining({ path: "name", message: expect.any(String) }),
        expect.objectContaining({ path: "serviceVariant", message: expect.any(String) }),
      ]),
    });
  });

  it.each(enquirySourcePages)("accepts an enquiry from %s through the same endpoint", async (sourcePage) => {
    const id = randomUUID();
    const key = randomUUID();
    const save = vi.fn<SubmitEnquiry>().mockResolvedValue({ outcome: "created", id });
    const payload = { ...contact, sourcePage, serviceSlug: "bridal-makeup" };
    await request(appForTest({}, undefined, save)).post(endpoint)
      .set("Idempotency-Key", key)
      .send(payload)
      .expect(201, { data: { id } });

    expect(save).toHaveBeenCalledWith(payload, key);
  });

  it("allows a phone-only enquiry with no selected service", async () => {
    const save = vi.fn<SubmitEnquiry>().mockResolvedValue({ outcome: "created", id: randomUUID() });
    await request(appForTest({}, undefined, save)).post(endpoint)
      .set("Idempotency-Key", randomUUID())
      .send({ name: "Test Customer", phone: "+1 202 555 0100", sourcePage: "contact" })
      .expect(201);
  });

  it.each([
    { name: "Test Customer", sourcePage: "home" },
    { ...contact, sourcePage: "https://example.com/home" },
    { ...contact, serviceSlug: "Bridal Makeup" },
    { ...contact, email: "unreachable" },
    { ...contact, name: "Test\u0000Customer" },
    { ...contact, status: "confirmed" },
  ])("rejects invalid enquiry payloads", async (payload) => {
    const save = vi.fn<SubmitEnquiry>();
    await request(appForTest({}, undefined, save)).post(endpoint)
      .set("Idempotency-Key", randomUUID())
      .send(payload)
      .expect(422);
    expect(save).not.toHaveBeenCalled();
  });

  it("requires a client submission key and rejects malformed or oversized bodies", async () => {
    const app = appForTest();
    await request(app).post(endpoint).send(contact).expect(400);
    const invalid = await request(app).post(endpoint).type("json")
      .set("Idempotency-Key", randomUUID()).send('{"name":"private contact detail"').expect(400);
    expect(invalid.text).not.toContain("private contact detail");
    await request(app).post(endpoint).type("text").send("not JSON").expect(415);
    await request(app).post(endpoint).set("Idempotency-Key", randomUUID())
      .send({ ...contact, message: "a".repeat(17_000) }).expect(413);
  });

  it("allows the submission preflight for an approved website origin", async () => {
    const origin = "https://website.example.com";
    await request(appForTest({ CORS_ORIGINS: origin })).options(endpoint)
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type, idempotency-key")
      .expect(204)
      .expect("Access-Control-Allow-Origin", origin)
      .expect("Access-Control-Allow-Methods", /POST/)
      .expect("Access-Control-Allow-Headers", /Idempotency-Key/i);
  });

  it("limits enquiry submissions separately and offers no public enquiry list", async () => {
    const save = vi.fn<SubmitEnquiry>().mockResolvedValue({ outcome: "created", id: randomUUID() });
    const app = appForTest({ ENQUIRY_RATE_LIMIT_MAX_REQUESTS: "1" }, undefined, save);
    await request(app).post(endpoint).set("Idempotency-Key", randomUUID()).send(contact).expect(201);
    await request(app).post(endpoint).set("Idempotency-Key", randomUUID()).send(contact).expect(429);
    await request(app).get(endpoint).expect(404);
    expect(save).toHaveBeenCalledOnce();
  });

  it("returns an actionable response when a selected service is unavailable", async () => {
    const save = vi.fn<SubmitEnquiry>().mockResolvedValue({ outcome: "service_unavailable" });
    const response = await request(appForTest({}, undefined, save)).post(endpoint)
      .set("Idempotency-Key", randomUUID())
      .send({ ...contact, serviceSlug: "unavailable-look" })
      .expect(422);
    expect(response.body.code).toBe("service_unavailable");
  });
});

describe("public service catalogue", () => {
  it("serves the catalogue using validated pagination and search inputs", async () => {
    const result = {
      data: [{ slug: "occasion-makeup", name: "Occasion Makeup", description: "Makeup for special occasions." }],
      page: { nextCursor: null },
    };
    const list = vi.fn<ListPublicServices>().mockResolvedValue(result);
    const app = appForTest({}, undefined, undefined, list);
    await request(app).get("/api/v1/services?after=bridal-makeup&limit=5&q=Occasion").expect(200, result);
    expect(list).toHaveBeenCalledWith({ after: "bridal-makeup", limit: 5, q: "Occasion" });
    await request(app).get("/api/v1/services").expect(200, result);
    expect(list).toHaveBeenLastCalledWith({ limit: 24 });
  });

  it.each(["limit=0", "limit=101", "limit=1&limit=2", "after=Invalid%20Slug", "q=", "published=false"])(
    "rejects unsupported catalogue input %s",
    async (query) => {
      const list = vi.fn<ListPublicServices>();
      await request(appForTest({}, undefined, undefined, list)).get("/api/v1/services?" + query).expect(400);
      expect(list).not.toHaveBeenCalled();
    },
  );
});
