import pino from "pino";

export function createLogger(level: string = "info") {
  return pino({
    name: "makeuplounge",
    level,
    redact: {
      paths: [
        "DATABASE_URL",
        "databaseUrl",
        "*.password",
        "*.passwordHash",
        "*.token",
        "*.refreshToken",
        "*.authorization",
        "*.cookie",
        '*["set-cookie"]',
        "req.headers",
        "req.body",
      ],
      remove: true,
    },
  });
}
