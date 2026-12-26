import { z } from "zod";
import { adminLogin } from "../modules/admin/credentials.js";
import { catalogueCategorySchema, catalogueEntrySchema, serviceSlugSchema } from "../modules/catalogue/schema.js";
import { mediaFormats, uploadLimits } from "../modules/media/storage.js";
import { pageChange, pageKey, pageSchemas } from "../modules/site-content/schema.js";
import {
  internalErrorResponse, invalidJsonResponse, jsonResponse, mediaReadResponses, oversizedJsonResponse,
  problemResponse, rangeHeader, rateLimitedResponse, requestIdHeader, unsupportedEncodingResponse,
} from "./openapi-responses.js";
import type { JsonSchema } from "./openapi-responses.js";

const string = { type: "string" };
const uuid = { type: "string", format: "uuid" };
const date = { type: "string", format: "date-time" };
const nullableString = { type: ["string", "null"] };
const nullableDate = { type: ["string", "null"], format: "date-time" };
const object = (properties: Record<string, JsonSchema>) => ({ type: "object", properties, required: Object.keys(properties) });
const data = (schema: JsonSchema) => object({ data: schema });
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });

const csrfHeader = {
  name: "X-CSRF-Token",
  in: "header",
  required: true,
  description: "The CSRF value returned by login or GET /api/v1/admin/session. Mutations also require the configured browser Origin.",
  schema: { type: "string", pattern: "^[0-9a-f]{64}$" },
};
const pathParameter = (name: string, schema: JsonSchema) => ({ name, in: "path", required: true, schema });
const after = (schema: JsonSchema) => ({ name: "after", in: "query", schema, description: "The nextCursor from the previous page." });
const jsonBody = (schema: JsonSchema, limit: string) => ({
  required: true,
  description: "Up to " + limit + " of uncompressed JSON.",
  content: { "application/json": { schema } },
});
const adminRequired = { security: [{ AdminSession: [] }, { LocalAdminSession: [] }] };
const unauthenticated = problemResponse("Admin sign-in is required or the session expired.");
const forbidden = problemResponse("The request Origin or CSRF token was rejected.");
const badCursor = problemResponse("The pagination cursor is invalid.");
const commonErrors = { "429": rateLimitedResponse, "500": internalErrorResponse };
const jsonBodyErrors = (limit: string) => ({
  "400": invalidJsonResponse,
  "413": oversizedJsonResponse(limit),
  "415": unsupportedEncodingResponse,
});
const noContent = { description: "Completed successfully.", headers: { "X-Request-Id": requestIdHeader } };
const contentSchemas = Object.fromEntries(Object.entries(pageSchemas).map(([page, schema]) => [
  "WebsitePage_" + page, z.toJSONSchema(schema),
]));
const pageEditor = {
  version: { type: "integer", minimum: 0 },
  draft: { type: ["object", "null"], description: "Editable page content. Drafts may omit top-level fields." },
  publishedAt: nullableDate,
  updatedAt: date,
  updatedBy: nullableString,
};
const listSchema = (item: JsonSchema) => ({
  data: { type: "array", items: item },
  page: object({ nextCursor: nullableString }),
});
const adminSession = data(object({ email: { type: "string", format: "email" }, csrf: csrfHeader.schema }));
const inboxFields = { id: uuid, name: string, email: nullableString, phone: nullableString, createdAt: date };

export const websitePageSchemas = {
  ...contentSchemas,
  PublishedWebsitePage: data({
    oneOf: pageKey.options.map((page) => object({
      page: { type: "string", const: page },
      content: ref("WebsitePage_" + page),
      publishedAt: date,
      ...(page === "home" ? { featuredServices: { type: "array", items: ref("CatalogueService") } } : {}),
    })),
  }),
};

export const adminSecuritySchemes = {
  AdminSession: { type: "apiKey", in: "cookie", name: "__Host-makeuplounge-admin", description: "HTTPS admin session." },
  LocalAdminSession: { type: "apiKey", in: "cookie", name: "makeuplounge-admin", description: "HTTP local admin session." },
};

export const adminSchemas = {
  AdminSessionResponse: adminSession,
  AdminPage: data(object(pageEditor)),
  AdminPageEditor: data(object({ ...pageEditor, label: string, schema: { type: "object" } })),
  AdminCataloguePage: object({
    ...listSchema({ allOf: [ref("CatalogueServiceFields"), object({ published: { type: "boolean" } })] }),
    categories: { type: "array", items: z.toJSONSchema(catalogueCategorySchema) },
    variantSchema: { type: "object" },
  }),
  AdminAppointmentEnquiryPage: object(listSchema(object({
    ...inboxFields,
    sourcePage: z.toJSONSchema(pageKey),
    serviceSlug: nullableString,
    serviceVariant: nullableString,
    serviceVariantLabel: nullableString,
    service: { oneOf: [object({ name: string }), { type: "null" }] },
    message: nullableString,
  }))),
  AdminContactQueryPage: object(listSchema(object({
    ...inboxFields, subject: string, message: string, resolvedAt: nullableDate,
  }))),
  AdminMediaReceipt: data(object({
    id: uuid, kind: { enum: ["photo", "reel"] }, url: string,
    mimeType: { enum: [...mediaFormats.photo, ...mediaFormats.reel] },
    bytes: { type: "integer", minimum: 1, maximum: uploadLimits.reel },
  })),
};

export const adminPaths = {
  "/api/v1/admin/login": {
    post: {
      operationId: "adminLogin",
      summary: "Sign in at the configured browser origin",
      requestBody: jsonBody(z.toJSONSchema(adminLogin, { io: "input" }), "4 KiB"),
      responses: {
        ...commonErrors, ...jsonBodyErrors("4 KiB"),
        "200": {
          ...jsonResponse("Signed in. The browser stores the session cookie and the client retains the CSRF value in memory.", ref("AdminSessionResponse")),
          headers: { "X-Request-Id": requestIdHeader, "Set-Cookie": { schema: string } },
        },
        "401": problemResponse("Invalid credentials."),
        "403": forbidden,
      },
    },
  },
  "/api/v1/admin/session": {
    get: {
      ...adminRequired, operationId: "getAdminSession", summary: "Read the current account and session CSRF token",
      responses: { ...commonErrors, "200": jsonResponse("Active session.", ref("AdminSessionResponse")), "401": unauthenticated },
    },
  },
  "/api/v1/admin/logout": {
    post: {
      ...adminRequired, operationId: "adminLogout", summary: "Revoke the current session", parameters: [csrfHeader],
      responses: {
        ...commonErrors,
        "204": {
          ...noContent,
          headers: { ...noContent.headers, "Set-Cookie": { description: "Clears the session cookie.", schema: string } },
        },
        "401": unauthenticated, "403": forbidden,
      },
    },
  },
  "/api/v1/admin/pages/{page}": {
    parameters: [pathParameter("page", z.toJSONSchema(pageKey))],
    get: {
      ...adminRequired, operationId: "getAdminPage", summary: "Load the page draft and its content schema",
      responses: {
        ...commonErrors,
        "200": jsonResponse("Current draft and revision.", ref("AdminPageEditor")),
        "401": unauthenticated, "404": problemResponse("Unknown page."),
      },
    },
    put: {
      ...adminRequired, operationId: "changeAdminPage", summary: "Save a draft, publish a page, or unpublish it",
      parameters: [csrfHeader],
      requestBody: jsonBody({
        ...z.toJSONSchema(pageChange, { io: "input" }),
        description: "Use the page-specific schema returned by GET. Save allows omitted top-level fields. Publish requires valid complete entries.",
      }, "512 KiB"),
      responses: {
        ...commonErrors, ...jsonBodyErrors("512 KiB"),
        "200": jsonResponse("Page updated.", ref("AdminPage")), "401": unauthenticated, "403": forbidden,
        "404": problemResponse("Unknown page."), "409": problemResponse("A newer revision is available."),
        "422": problemResponse("The edit, page fields, or referenced media or services are invalid."),
      },
    },
  },
  "/api/v1/admin/catalogue": {
    get: {
      ...adminRequired, operationId: "listAdminCatalogue", summary: "List all services, including unpublished entries",
      parameters: [after(z.toJSONSchema(serviceSlugSchema))],
      responses: {
        ...commonErrors,
        "200": jsonResponse("Catalogue page with editor metadata.", ref("AdminCataloguePage")),
        "400": badCursor, "401": unauthenticated,
      },
    },
  },
  "/api/v1/admin/catalogue/{slug}": {
    put: {
      ...adminRequired, operationId: "saveAdminService", summary: "Create or replace a service by its stable slug",
      parameters: [pathParameter("slug", z.toJSONSchema(serviceSlugSchema)), csrfHeader],
      requestBody: jsonBody(z.toJSONSchema(catalogueEntrySchema, { io: "input" }), "512 KiB"),
      responses: {
        ...commonErrors, ...jsonBodyErrors("512 KiB"),
        "200": jsonResponse("Service record saved.", data(object({ slug: string, name: string, published: { type: "boolean" } }))),
        "401": unauthenticated, "403": forbidden, "422": problemResponse("The service data or slug is invalid."),
      },
    },
  },
  "/api/v1/admin/enquiries": {
    get: {
      ...adminRequired, operationId: "listAdminAppointmentEnquiries", summary: "Read the appointment enquiry inbox",
      parameters: [after(uuid)],
      responses: {
        ...commonErrors,
        "200": jsonResponse("Newest enquiries first.", ref("AdminAppointmentEnquiryPage")),
        "400": badCursor, "401": unauthenticated,
      },
    },
  },
  "/api/v1/admin/contact-queries": {
    get: {
      ...adminRequired, operationId: "listAdminContactQueries", summary: "Read the general contact query inbox",
      parameters: [after(uuid)],
      responses: {
        ...commonErrors,
        "200": jsonResponse("Newest contact queries first.", ref("AdminContactQueryPage")),
        "400": badCursor, "401": unauthenticated,
      },
    },
  },
  "/api/v1/admin/contact-queries/{id}": {
    put: {
      ...adminRequired, operationId: "setContactQueryResolution", summary: "Resolve or reopen a contact query",
      parameters: [pathParameter("id", uuid), csrfHeader],
      requestBody: jsonBody({ ...object({ resolved: { type: "boolean" } }), additionalProperties: false }, "2 KiB"),
      responses: {
        ...commonErrors, ...jsonBodyErrors("2 KiB"),
        "204": noContent, "401": unauthenticated, "403": forbidden, "422": problemResponse("Invalid query ID or status."),
      },
    },
  },
  "/api/v1/admin/media/{target}": {
    post: {
      ...adminRequired, operationId: "uploadAdminMedia", summary: "Upload a raw photo or reel",
      parameters: [pathParameter("target", { enum: ["photo", "reel"] }), csrfHeader],
      requestBody: {
        required: true,
        description: "Send the file directly as the body. Use the matching MIME type and a known Content-Length. Limits are 10 MiB for photos and 80 MiB for reels.",
        content: Object.fromEntries([...mediaFormats.photo, ...mediaFormats.reel].map((mime) => [mime, { schema: { type: "string", format: "binary" } }])),
      },
      responses: {
        ...commonErrors,
        "201": jsonResponse("Upload saved. Store data.url in a page field.", ref("AdminMediaReceipt")),
        "401": unauthenticated, "403": forbidden,
        "411": problemResponse("The file length is missing."), "413": problemResponse("The file exceeds the size limit."),
        "415": problemResponse("The MIME type or encoding is unsupported."),
        "422": problemResponse("The target is unknown, the file is empty, or the file does not match the selected format."),
      },
    },
    get: {
      ...adminRequired, operationId: "getAdminMediaPreview", summary: "View or play a private draft upload",
      parameters: [pathParameter("target", z.toJSONSchema(z.uuid({ version: "v4" }))), rangeHeader],
      responses: { ...mediaReadResponses, "401": unauthenticated },
    },
  },
};
