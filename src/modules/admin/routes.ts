import { json, Router } from "express";
import type { CookieOptions, Request } from "express";
import { z } from "zod";
import { sendProblem } from "../../common/problem.js";
import { createRateLimiter } from "../../middlewares/rate-limiting.js";
import type { createCatalogueRepository } from "../catalogue/repository.js";
import { catalogueCategorySchema, catalogueEntrySchema, serviceSlugSchema, serviceVariantsSchema } from "../catalogue/schema.js";
import { toPublicService } from "../catalogue/service.js";
import type { createEnquiryRepository } from "../enquiries/repository.js";
import type { createContactRepository } from "../contact/routes.js";
import type { createSiteContentRepository } from "../site-content/repository.js";
import { pageChange, pageKey, pageLabels, pageSchemas } from "../site-content/schema.js";
import { adminLogin, matchesCsrfToken, sessionCsrfToken } from "./credentials.js";
import { sessionDurationMs } from "./sessions.js";
import type { createAdminSessions } from "./sessions.js";

interface AdminDependencies {
  origin: string;
  sessions: ReturnType<typeof createAdminSessions>;
  content: ReturnType<typeof createSiteContentRepository>;
  catalogue: ReturnType<typeof createCatalogueRepository>;
  enquiries: ReturnType<typeof createEnquiryRepository>;
  contacts: ReturnType<typeof createContactRepository>;
  media: Router;
}

const catalogueCursor = z.strictObject({ after: serviceSlugSchema.optional() });
const enquiryCursor = z.strictObject({ after: z.uuid().optional() });
const pageSize = 20;

export function adminRoutes({ origin, sessions, content, catalogue, enquiries, contacts, media }: AdminDependencies): Router {
  const router = Router();
  const secure = origin.startsWith("https://");
  const cookieName = secure ? "__Host-makeuplounge-admin" : "makeuplounge-admin";
  const cookieOptions: CookieOptions = { path: "/", secure, httpOnly: true, sameSite: "strict" };

  function cookieToken(request: Request): string | undefined {
    const cookie = request.get("Cookie")?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(cookieName + "="));
    const token = cookie?.slice(cookieName.length + 1);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
  }

  router.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (request.method !== "GET" && request.method !== "HEAD" && request.get("Origin") !== origin) {
      sendProblem(response, 403, "invalid_admin_origin", "Open the admin panel at its configured address.");
      return;
    }
    next();
  });

  router.post("/login", createRateLimiter(15 * 60_000, 8, "admin-login"), json({ limit: "4kb", inflate: false }), async (request, response) => {
    const input = adminLogin.safeParse(request.body);
    const session = input.success ? await sessions.login(input.data.email, input.data.password) : null;
    if (!session) {
      sendProblem(response, 401, "invalid_credentials", "The email or password was not accepted.");
      return;
    }
    response.cookie(cookieName, session.token, { ...cookieOptions, maxAge: sessionDurationMs });
    response.json({ data: { email: session.email, csrf: sessionCsrfToken(session.token) } });
  });

  router.use(async (request, response, next) => {
    const token = cookieToken(request);
    const email = token ? await sessions.lookup(token) : null;
    if (!token || !email) {
      sendProblem(response, 401, "admin_sign_in_required", "Sign in to use the admin panel.");
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD" &&
      !matchesCsrfToken(token, request.get("X-CSRF-Token"))) {
      sendProblem(response, 403, "invalid_csrf_token", "Reload the admin panel before saving.");
      return;
    }
    response.locals.adminEmail = email;
    response.locals.adminToken = token;
    next();
  });

  router.get("/session", (_request, response) => {
    response.json({ data: { email: response.locals.adminEmail, csrf: sessionCsrfToken(response.locals.adminToken) } });
  });

  router.post("/logout", async (_request, response) => {
    await sessions.revoke(response.locals.adminToken);
    response.clearCookie(cookieName, cookieOptions).status(204).end();
  });
  router.use("/media", media);

  router.get("/pages/:page", async (request, response) => {
    const parsed = pageKey.safeParse(request.params.page);
    if (!parsed.success) {
      sendProblem(response, 404, "unknown_page", "Select one of the six website pages.");
      return;
    }
    const row = await content.getDraft(parsed.data);
    response.json({ data: { ...row, label: pageLabels[parsed.data], schema: z.toJSONSchema(pageSchemas[parsed.data]) } });
  });

  router.put("/pages/:page", json({ limit: "512kb", inflate: false }), async (request, response) => {
    const parsed = pageKey.safeParse(request.params.page);
    if (!parsed.success) {
      sendProblem(response, 404, "unknown_page", "Select one of the six website pages.");
      return;
    }
    const change = pageChange.safeParse(request.body);
    if (!change.success) {
      sendProblem(response, 422, "invalid_page_change", "Provide a page edit action and its current version.", change.error.issues);
      return;
    }
    const { action, version } = change.data;
    let nextContent;
    if (action !== "unpublish" && "content" in change.data) {
      const schema = pageSchemas[parsed.data];
      const contentResult = (action === "save" ? schema.partial() : schema).safeParse(change.data.content);
      if (!contentResult.success) {
        sendProblem(response, 422, "invalid_page_content", "Check the highlighted page fields.", contentResult.error.issues);
        return;
      }
      nextContent = contentResult.data;
      if (action === "publish" && "featuredServiceSlugs" in nextContent && nextContent.featuredServiceSlugs?.length) {
        const services = await catalogue.listFeatured(nextContent.featuredServiceSlugs);
        if (services.length !== nextContent.featuredServiceSlugs.length) {
          sendProblem(response, 422, "invalid_featured_services", "Use the slugs of published services in Featured makeup experiences.");
          return;
        }
      }
    }
    const result = await content.update(parsed.data, version, action, response.locals.adminEmail, nextContent);
    if (result.invalidMedia) {
      sendProblem(response, 422, "invalid_page_media", "Choose an uploaded photo or reel that matches its field.");
      return;
    }
    if (!result.count) {
      sendProblem(response, 409, "page_changed", "This page changed in another session. Reload it before saving.");
      return;
    }
    response.json({ data: await content.getDraft(parsed.data) });
  });

  router.get("/catalogue", async (request, response) => {
    const query = catalogueCursor.safeParse(request.query);
    if (!query.success) {
      sendProblem(response, 400, "invalid_cursor", "Use the catalogue cursor from the previous page.");
      return;
    }
    const rows = await catalogue.listForAdmin(pageSize + 1, query.data.after);
    const data = rows.slice(0, pageSize).map((row) => ({ ...toPublicService(row), published: row.published }));
    response.json({
      data, page: { nextCursor: rows.length > pageSize ? data.at(-1)?.slug : null },
      categories: catalogueCategorySchema.options, variantSchema: z.toJSONSchema(serviceVariantsSchema),
    });
  });

  router.put("/catalogue/:slug", json({ limit: "512kb", inflate: false }), async (request, response) => {
    const entry = catalogueEntrySchema.safeParse(request.body);
    if (!entry.success) {
      sendProblem(response, 422, "invalid_service", "Check the service details and price options.", entry.error.issues);
      return;
    }
    if (entry.data.slug !== request.params.slug) {
      sendProblem(response, 422, "service_slug_mismatch", "The service key in the URL must match the body.");
      return;
    }
    response.json({ data: await catalogue.save(entry.data) });
  });

  router.get("/enquiries", async (request, response) => {
    const query = enquiryCursor.safeParse(request.query);
    if (!query.success) {
      sendProblem(response, 400, "invalid_cursor", "Use the enquiry cursor from the previous page.");
      return;
    }
    const rows = await enquiries.list(pageSize + 1, query.data.after);
    const data = rows.slice(0, pageSize);
    response.json({ data, page: { nextCursor: rows.length > pageSize ? data.at(-1)?.id : null } });
  });

  router.get("/contact-queries", async (request, response) => {
    const query = enquiryCursor.safeParse(request.query);
    if (!query.success) {
      sendProblem(response, 400, "invalid_cursor", "Use the contact query cursor from the previous page.");
      return;
    }
    const rows = await contacts.list(pageSize + 1, query.data.after);
    const data = rows.slice(0, pageSize);
    response.json({ data, page: { nextCursor: rows.length > pageSize ? data.at(-1)?.id : null } });
  });

  router.put("/contact-queries/:id", json({ limit: "2kb", inflate: false }), async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = z.strictObject({ resolved: z.boolean() }).safeParse(request.body);
    if (!id.success || !input.success) {
      sendProblem(response, 422, "invalid_contact_query_status", "Choose a valid query and its resolution status.");
      return;
    }
    await contacts.setResolved(id.data, input.data.resolved);
    response.status(204).end();
  });

  return router;
}
