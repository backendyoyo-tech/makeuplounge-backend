export type JsonSchema = Record<string, unknown>;

export const requestIdHeader = {
  description: "Server-generated request correlation identifier.",
  schema: { type: "string", format: "uuid" },
};

export function jsonResponse(description: string, schema: JsonSchema) {
  return {
    description,
    headers: { "X-Request-Id": requestIdHeader },
    content: { "application/json": { schema } },
  };
}

export function problemResponse(description: string) {
  return {
    description,
    headers: { "X-Request-Id": requestIdHeader },
    content: {
      "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } },
    },
  };
}
