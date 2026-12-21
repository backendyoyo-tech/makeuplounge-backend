import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/common/logger.js";
import { loadEnvironment } from "../src/config/environment.js";

function appForTest(overrides: NodeJS.ProcessEnv = {}, checkReadiness = async () => true) {
  return createApp({
    config: loadEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://runtime@localhost/makeuplounge_test",
      ...overrides,
    }),
    logger: createLogger("silent"),
    checkReadiness,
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
    expect(specification.body.openapi).toBe("3.1.0");
    expect(specification.body.paths["/health/ready"].get.responses).toHaveProperty("503");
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
