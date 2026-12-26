import { isIP } from "node:net";
import { z } from "zod";

const integer = (minimum: number, maximum: number) =>
  z.coerce.number().int().min(minimum).max(maximum);

const csv = z.string().default("").transform((value) =>
  [...new Set(value.split(",").map((entry) => entry.trim()).filter(Boolean))],
);

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ["postgresql:", "postgres:"].includes(url.protocol) &&
      url.hostname.length > 0 &&
      url.pathname.length > 1 &&
      !url.hash
    );
  } catch {
    return false;
  }
}

function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}

function isProxyAddress(value: string): boolean {
  const [address = "", prefix, ...rest] = value.split("/");
  const family = isIP(address);
  if (!family || rest.length) {
    return false;
  }

  return prefix === undefined ||
    (/^[1-9]\d*$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128));
}

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: integer(1, 65535).default(3000),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"]).default("info"),
  DATABASE_URL: z.string().trim().refine(isPostgresUrl, "Expected a PostgreSQL database URL"),
  ADMIN_DATABASE_URL: z.string().trim().default("").refine((value) => !value || isPostgresUrl(value)),
  ADMIN_ORIGIN: z.string().trim().default("").refine((value) => !value || isOrigin(value)),
  MEDIA_DIRECTORY: z.string().trim().min(1).default("media-data"),
  DB_POOL_MAX: integer(1, 100).default(10),
  DB_TIMEOUT_MS: integer(100, 10_000).default(1_500),
  ENABLE_API_DOCS: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  CORS_ORIGINS: csv.refine((origins) => origins.every(isOrigin), "Expected exact HTTP origins"),
  TRUST_PROXY: csv.refine((proxies) => proxies.every(isProxyAddress), "Expected IPs or CIDRs"),
  RATE_LIMIT_WINDOW_MS: integer(1_000, 3_600_000).default(60_000),
  RATE_LIMIT_MAX_REQUESTS: integer(1, 100_000).default(120),
  ENQUIRY_RATE_LIMIT_WINDOW_MS: integer(1_000, 3_600_000).default(900_000),
  ENQUIRY_RATE_LIMIT_MAX_REQUESTS: integer(1, 100_000).default(12),
  SHUTDOWN_TIMEOUT_MS: integer(1_000, 120_000).default(10_000),
}).superRefine((config, context) => {
  if (config.ADMIN_DATABASE_URL && (!config.ADMIN_ORIGIN ||
    (config.NODE_ENV === "production" && !config.ADMIN_ORIGIN.startsWith("https://")))) {
    context.addIssue({ code: "custom", path: ["ADMIN_ORIGIN"], message: "Configure the admin browser origin and use HTTPS in production" });
  }
});

export type Environment = z.output<typeof environmentSchema>;

export class EnvironmentError extends Error {
  constructor(readonly fields: string[]) {
    super("Invalid environment configuration");
  }
}

export function loadEnvironment(input: NodeJS.ProcessEnv = process.env): Environment {
  const result = environmentSchema.safeParse(input);
  if (!result.success) {
    throw new EnvironmentError([...new Set(result.error.issues.map((issue) => issue.path.join(".")))]);
  }
  return result.data;
}
