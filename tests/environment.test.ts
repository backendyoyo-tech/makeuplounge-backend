import { describe, expect, it } from "vitest";
import { EnvironmentError, loadEnvironment } from "../src/config/environment.js";

const databaseUrl = "postgresql://runtime@localhost/makeuplounge_test";

describe("environment", () => {
  it("uses conservative defaults and parses explicit allowlists", () => {
    const config = loadEnvironment({
      DATABASE_URL: databaseUrl,
      CORS_ORIGINS: "https://console.example.com, https://console.example.com",
      TRUST_PROXY: "127.0.0.1,2001:db8::/48",
    });

    expect(config).toMatchObject({
      PORT: 3000,
      HOST: "127.0.0.1",
      ENABLE_API_DOCS: false,
      CORS_ORIGINS: ["https://console.example.com"],
      TRUST_PROXY: ["127.0.0.1", "2001:db8::/48"],
    });
  });

  it("reports all invalid field names without echoing environment values", () => {
    try {
      loadEnvironment({
        DATABASE_URL: "https://example.com/secret-from-environment",
        PORT: "70000",
        DB_POOL_MAX: "0",
        CORS_ORIGINS: "*",
        TRUST_PROXY: "0.0.0.0/0",
        ENABLE_API_DOCS: "yes",
      });
      throw new Error("Expected invalid configuration");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentError);
      expect(error).toMatchObject({
        fields: expect.arrayContaining([
          "DATABASE_URL", "PORT", "DB_POOL_MAX", "CORS_ORIGINS", "TRUST_PROXY", "ENABLE_API_DOCS",
        ]),
      });
      expect(JSON.stringify(error)).not.toContain("secret-from-environment");
    }
  });

  it("requires a PostgreSQL database URL", () => {
    expect(() => loadEnvironment({})).toThrow(EnvironmentError);
  });
});
