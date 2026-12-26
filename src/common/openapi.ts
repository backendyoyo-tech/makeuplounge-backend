import { z } from "zod";
import { catalogueCategorySchema, servicePriceSchema, serviceSlugSchema, serviceVariantsSchema } from "../modules/catalogue/schema.js";
import { contactQuerySchema } from "../modules/contact/routes.js";
import { enquirySchema } from "../modules/enquiries/schema.js";
import { pageKey } from "../modules/site-content/schema.js";
import { adminPaths, adminSchemas, adminSecuritySchemes, websitePageSchemas } from "./openapi-admin.js";
import { jsonResponse, problemResponse, requestIdHeader } from "./openapi-responses.js";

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

const enquiryResponse = (description: string) => ({
  description,
  headers: { "X-Request-Id": requestIdHeader },
  content: {
    "application/json": { schema: { $ref: "#/components/schemas/EnquiryReceipt" } },
  },
});

const catalogueFields = {
  type: "object",
  required: ["slug", "name", "description"],
  properties: {
    slug: z.toJSONSchema(serviceSlugSchema),
    name: { type: "string", maxLength: 120 },
    description: { type: "string", maxLength: 2000 },
    category: z.toJSONSchema(catalogueCategorySchema),
    price: z.toJSONSchema(servicePriceSchema),
    variants: z.toJSONSchema(serviceVariantsSchema),
  },
};

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Makeup Lounge Backend",
    version: "0.1.0",
  },
  paths: {
    ...adminPaths,
    "/api/v1/contact-queries": {
      post: {
        operationId: "submitContactQuery",
        summary: "Send a general customer query for staff follow-up",
        parameters: [{
          name: "Idempotency-Key", in: "header", required: true,
          schema: { type: "string", format: "uuid" },
        }],
        requestBody: { required: true, content: { "application/json": { schema: {
          ...z.toJSONSchema(contactQuerySchema, { io: "input" }),
          anyOf: [{ required: ["email"] }, { required: ["phone"] }],
        } } } },
        responses: {
          "200": enquiryResponse("Previously accepted query."),
          "201": enquiryResponse("Query received."),
          "400": problemResponse("The submission key or request JSON is invalid."),
          "409": problemResponse("The key already identifies a different query."),
          "422": problemResponse("Check the contact details, subject, and message."),
          "429": problemResponse("Submission rate limit reached."),
        },
      },
    },
    "/media/{id}": {
      get: {
        operationId: "getPublishedMedia",
        summary: "Read a published photo or reel. Supports byte ranges.",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: {
          "200": { description: "Media bytes." },
          "206": { description: "Requested byte range." },
          "404": problemResponse("This media is unavailable."),
        },
      },
    },
    "/api/v1/pages/{page}": {
      get: {
        operationId: "getPublishedPage",
        summary: "Read the published content of a website page",
        parameters: [{ in: "path", name: "page", required: true, schema: z.toJSONSchema(pageKey) }],
        responses: {
          "200": jsonResponse("Published content for this page. Home also includes published featured services.", {
            $ref: "#/components/schemas/PublishedWebsitePage",
          }),
          "404": problemResponse("The requested page has no published content."),
          "429": problemResponse("Request rate limit reached."),
        },
      },
    },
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
    "/api/v1/appointment-enquiries": {
      post: {
        operationId: "submitAppointmentEnquiry",
        summary: "Submit an appointment enquiry for staff follow-up",
        description: "Use this operation from every public page. Reuse the key for retries of one submission.",
        parameters: [{
          in: "header",
          name: "Idempotency-Key",
          required: true,
          description: "A version 4 UUID generated for this submission.",
          schema: { type: "string", format: "uuid" },
        }],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/EnquirySubmission" } },
          },
        },
        responses: {
          "200": enquiryResponse("Previously accepted submission."),
          "201": enquiryResponse("Enquiry received for follow-up."),
          "400": problemResponse("Invalid JSON or missing or invalid submission key."),
          "409": problemResponse("The submission key already identifies a different enquiry."),
          "413": problemResponse("The request body exceeds 16 KB."),
          "415": problemResponse("Expected uncompressed JSON with a supported charset."),
          "422": problemResponse("Enquiry validation failed or the selected service is unavailable."),
          "429": problemResponse("Submission rate limit reached."),
          "500": problemResponse("The enquiry could not be recorded."),
        },
      },
    },
    "/api/v1/services": {
      get: {
        operationId: "listPublishedServices",
        summary: "List published services for Our Services",
        parameters: [
          { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 24 } },
          { in: "query", name: "after", description: "The previous page's nextCursor.", schema: z.toJSONSchema(serviceSlugSchema) },
          { in: "query", name: "q", description: "Literal, case-insensitive search across names and descriptions.", schema: { type: "string", minLength: 1, maxLength: 100 } },
          { in: "query", name: "category", schema: z.toJSONSchema(catalogueCategorySchema) },
        ],
        responses: {
          "200": {
            description: "Published services sorted by slug. Price is included when present.",
            headers: { "X-Request-Id": requestIdHeader },
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ServiceCataloguePage" } },
            },
          },
          "400": problemResponse("Invalid pagination or search parameters."),
          "429": problemResponse("Request rate limit reached."),
          "500": problemResponse("The catalogue could not be loaded."),
        },
      },
    },
  },
  components: {
    securitySchemes: adminSecuritySchemes,
    schemas: {
      ...adminSchemas,
      ...websitePageSchemas,
      CatalogueServiceFields: catalogueFields,
      CatalogueService: { ...catalogueFields, additionalProperties: false },
      ServiceCataloguePage: {
        type: "object",
        required: ["data", "page"],
        properties: {
          data: { type: "array", items: { $ref: "#/components/schemas/CatalogueService" } },
          page: {
            type: "object",
            required: ["nextCursor"],
            properties: { nextCursor: { type: ["string", "null"] } },
          },
        },
      },
      EnquirySubmission: {
        ...z.toJSONSchema(enquirySchema, { io: "input" }),
        anyOf: [{ required: ["email"] }, { required: ["phone"] }],
      },
      EnquiryReceipt: {
        type: "object",
        required: ["data"],
        additionalProperties: false,
        properties: {
          data: {
            type: "object",
            required: ["id"],
            additionalProperties: false,
            properties: { id: { type: "string", format: "uuid" } },
          },
        },
      },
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
          errors: { type: "array", items: {
            type: "object", required: ["path", "message"],
            properties: { path: { type: "string" }, message: { type: "string" } },
          } },
        },
      },
    },
  },
};
