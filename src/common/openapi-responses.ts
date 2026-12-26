import { mediaFormats } from "../modules/media/storage.js";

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

export const invalidJsonResponse = problemResponse("Invalid or incomplete JSON body.");
export const oversizedJsonResponse = (limit: string) => problemResponse("The request body exceeds " + limit + ".");
export const unsupportedEncodingResponse = problemResponse("Send uncompressed UTF-8 JSON.");
export const internalErrorResponse = problemResponse("The request could not be completed.");
export const rateLimitedResponse = {
  ...problemResponse("Request rate limit reached."),
  headers: {
    "X-Request-Id": requestIdHeader,
    "Retry-After": { description: "Seconds until retry is allowed.", schema: { type: "integer" } },
  },
};

const mediaContent = Object.fromEntries([...mediaFormats.photo, ...mediaFormats.reel].map((mime) => [
  mime, { schema: { type: "string", format: "binary" } },
]));

export const rangeHeader = {
  name: "Range", in: "header", description: "A byte range, for example bytes=0-1023.",
  schema: { type: "string" },
};

export const mediaReadResponses = {
  "200": { description: "Media bytes.", content: mediaContent },
  "206": {
    description: "Requested byte range.",
    headers: { "Content-Range": { schema: { type: "string" } } },
    content: mediaContent,
  },
  "304": { description: "The cached media is current." },
  "404": problemResponse("The media is unavailable."),
  "416": problemResponse("The requested media range is unavailable."),
  "429": rateLimitedResponse,
  "500": internalErrorResponse,
};
