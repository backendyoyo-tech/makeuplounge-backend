const requestIdHeader = {
  description: "Server-generated request correlation identifier.",
  schema: { type: "string", format: "uuid" },
};

const problemResponse = (description: string) => ({
  description,
  headers: { "X-Request-Id": requestIdHeader },
  content: {
    "application/problem+json": {
      schema: { $ref: "#/components/schemas/Problem" },
    },
  },
});

const healthResponse = (description: string, status: "ok" | "unavailable") => ({
  description,
  headers: { "X-Request-Id": requestIdHeader },
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["status"],
        additionalProperties: false,
        properties: { status: { const: status } },
      },
    },
  },
});

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Makeup Lounge Backend",
    version: "0.1.0",
  },
  paths: {
    "/health/live": {
      get: {
        operationId: "checkLiveness",
        summary: "Check whether the API process can serve requests",
        responses: {
          "200": healthResponse("Process is live.", "ok"),
          "400": problemResponse("Unsupported query parameter."),
        },
      },
    },
    "/health/ready": {
      get: {
        operationId: "checkReadiness",
        summary: "Check PostgreSQL connectivity and access to the project schema",
        responses: {
          "200": healthResponse("Service is ready.", "ok"),
          "400": problemResponse("Unsupported query parameter."),
          "503": healthResponse("Service is not ready.", "unavailable"),
        },
      },
    },
  },
  components: {
    schemas: {
      Problem: {
        type: "object",
        required: ["type", "title", "status", "code", "detail", "requestId"],
        properties: {
          type: { type: "string", format: "uri" },
          title: { type: "string" },
          status: { type: "integer" },
          code: { type: "string" },
          detail: { type: "string" },
          requestId: { type: "string", format: "uuid" },
        },
      },
    },
  },
};
