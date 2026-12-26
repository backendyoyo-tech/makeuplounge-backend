import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/common/logger.js";
import { loadEnvironment } from "../src/config/environment.js";
import { createDatabase } from "../src/database/client.js";
import { adminRoutes } from "../src/modules/admin/routes.js";
import { createAdminSessions } from "../src/modules/admin/sessions.js";
import { createCatalogueRepository } from "../src/modules/catalogue/repository.js";
import { createListPublicServices } from "../src/modules/catalogue/service.js";
import { contactRoutes, createContactRepository } from "../src/modules/contact/routes.js";
import { createEnquiryRepository } from "../src/modules/enquiries/repository.js";
import { createSubmitEnquiry } from "../src/modules/enquiries/service.js";
import { adminMediaRoutes, publicMediaRoutes } from "../src/modules/media/routes.js";
import { createMediaStorage } from "../src/modules/media/storage.js";
import { createSiteContentRepository } from "../src/modules/site-content/repository.js";
import { publicPageRoutes } from "../src/modules/site-content/routes.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const reviewerUrl = process.env.TEST_ENQUIRY_REVIEW_DATABASE_URL;
const editorUrl = process.env.TEST_CATALOGUE_WRITE_DATABASE_URL;
const adminUrl = process.env.TEST_ADMIN_DATABASE_URL;
const adminPassword = process.env.TEST_ADMIN_PASSWORD;
if (!databaseUrl || !reviewerUrl || !editorUrl || !adminUrl || !adminPassword) {
  throw new Error("Configure the runtime, reviewer, catalogue editor, and administrator test connections and TEST_ADMIN_PASSWORD.");
}

const config = loadEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  DB_TIMEOUT_MS: "1000",
});
const logger = createLogger("silent");
const database = createDatabase(config, logger);
const reviewer = createDatabase({ ...config, DATABASE_URL: reviewerUrl }, logger);
const editor = createDatabase({ ...config, DATABASE_URL: editorUrl }, logger);
const adminDatabase = createDatabase({ ...config, DATABASE_URL: adminUrl }, logger);
const enquiryRepository = createEnquiryRepository(reviewer.client);
const catalogueEditor = createCatalogueRepository(editor.client);
const adminOrigin = "http://admin.example.test";
const adminApi = "/api/v1/admin";
const credentials = { email: "admin-integration@example.com", password: adminPassword };
const temporaryRoot = resolve(tmpdir());
const mediaDirectory = mkdtempSync(join(temporaryRoot, "makeuplounge-media-test-"));
const mediaStorage = createMediaStorage(mediaDirectory);

afterAll(async () => {
  await Promise.all([database.disconnect(), reviewer.disconnect(), editor.disconnect(), adminDatabase.disconnect()]);
  if (dirname(mediaDirectory) === temporaryRoot && basename(mediaDirectory).startsWith("makeuplounge-media-test-")) {
    rmSync(mediaDirectory, { recursive: true, force: true });
  }
});

function appForDatabase(connection: typeof database) {
  const catalogue = createCatalogueRepository(connection.client);
  return createApp({
    config, logger,
    checkReadiness: connection.checkReadiness,
    listServices: createListPublicServices(catalogue),
    submitEnquiry: createSubmitEnquiry(createEnquiryRepository(connection.client), catalogue.findPublishedSelection),
    pages: publicPageRoutes(createSiteContentRepository(connection.client), catalogue),
    media: publicMediaRoutes(connection.client, mediaStorage),
    contact: contactRoutes(createContactRepository(connection.client), (_request, _response, next) => next()),
    admin: adminRoutes({
      origin: adminOrigin,
      sessions: createAdminSessions(adminDatabase.client),
      content: createSiteContentRepository(adminDatabase.client),
      catalogue: createCatalogueRepository(adminDatabase.client),
      enquiries: createEnquiryRepository(adminDatabase.client),
      contacts: createContactRepository(adminDatabase.client),
      media: adminMediaRoutes(adminDatabase.client, mediaStorage),
    }),
  });
}

describe("PostgreSQL readiness integration", () => {
  it("serves readiness using the migrated schema and real Prisma connection", async () => {
    const app = appForDatabase(database);
    await request(app).get("/health/ready").expect(200, { status: "ok" });
  });

  it("reports unavailable when PostgreSQL rejects the connection", async () => {
    const missingDatabaseUrl = new URL(config.DATABASE_URL);
    missingDatabaseUrl.pathname = "/makeuplounge_database_does_not_exist";
    const unreachable = createDatabase({
      ...config,
      DATABASE_URL: missingDatabaseUrl.href,
    }, logger);

    try {
      const app = appForDatabase(unreachable);
      const response = await request(app).get("/health/ready").expect(503);
      expect(response.body).toEqual({ status: "unavailable" });
      await request(app).get("/health/live").expect(200);
    } finally {
      await unreachable.disconnect();
    }
  });
});

describe("PostgreSQL enquiry integration", () => {
  it("records source attribution and gives concurrent retries one receipt", async () => {
    const app = appForDatabase(database);
    const endpoint = "/api/v1/appointment-enquiries";
    const key = randomUUID();
    const payload = {
      name: "Integration Customer",
      email: "integration@example.com",
      sourcePage: "bridal-groom",
      serviceSlug: "bridal-" + key,
      message: "Please contact me about wedding makeup.",
    };
    const service = {
      slug: payload.serviceSlug,
      name: "Wedding Makeup Test",
      description: "A published service for a test enquiry.",
      published: true,
    };
    await catalogueEditor.save(service);
    const [first, second] = await Promise.all([
      request(app).post(endpoint).set("Idempotency-Key", key).send(payload),
      request(app).post(endpoint).set("Idempotency-Key", key).send(payload),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body).toEqual({ data: { id: expect.any(String) } });
    expect(second.body).toEqual(first.body);
    await request(app).post(endpoint).set("Idempotency-Key", key)
      .send({ ...payload, sourcePage: "home" })
      .expect(409);

    const matches = (await enquiryRepository.list(25)).filter(
      (row) => row.serviceSlug === payload.serviceSlug,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ ...payload, id: first.body.data.id, service: { name: service.name } });

    await catalogueEditor.save({ ...service, published: false });
    await request(app).post(endpoint).set("Idempotency-Key", key)
      .send(payload).expect(200, first.body);
    const unpublished = await request(app).post(endpoint).set("Idempotency-Key", randomUUID())
      .send(payload).expect(422);
    expect(unpublished.body.code).toBe("service_unavailable");
    const unknown = await request(app).post(endpoint).set("Idempotency-Key", randomUUID())
      .send({ ...payload, serviceSlug: "unknown-" + randomUUID() }).expect(422);
    expect(unknown.body.code).toBe("service_unavailable");
    await expect(database.client.appointmentEnquiry.findMany({ select: { email: true } })).rejects.toThrow();
  });

  it("rejects records without contact details and preserves distinct submissions", async () => {
    const app = appForDatabase(database);
    const payload = { name: "Integration Customer", phone: "+1 202 555 0100", sourcePage: "contact" };
    await expect(database.client.appointmentEnquiry.createMany({
      data: {
        id: randomUUID(),
        submissionKey: randomUUID(),
        requestFingerprint: "0".repeat(64),
        name: payload.name,
        sourcePage: payload.sourcePage,
      },
    })).rejects.toThrow();

    const first = await request(app).post("/api/v1/appointment-enquiries")
      .set("Idempotency-Key", randomUUID()).send(payload).expect(201);
    const second = await request(app).post("/api/v1/appointment-enquiries")
      .set("Idempotency-Key", randomUUID()).send(payload).expect(201);
    expect(second.body.data.id).not.toBe(first.body.data.id);
    const page = await enquiryRepository.list(1);
    const latest = page[0];
    expect(latest).toBeDefined();
    const next = await enquiryRepository.list(1, latest?.id);
    expect(next[0]?.id).not.toBe(latest?.id);
    expect(next).toHaveLength(1);
  });
});

describe("PostgreSQL service catalogue", () => {
  it("shows published services with optional prices and supports stable pagination", async () => {
    const marker = "catalogue-" + randomUUID();
    const description = "Catalogue search marker " + marker;
    const examples = [
      { slug: marker + "-a", name: "Bridal Makeup %", description, published: true, price: { amount: "125.50", currency: "USD" } },
      { slug: marker + "-b", name: "Party Makeup", description, published: true },
      { slug: marker + "-c", name: "Consultation", description, published: true, price: { amount: "0", currency: "USD" } },
      { slug: marker + "-d", name: "Draft Makeup", description, published: false, price: { amount: "89", currency: "USD" } },
    ] as const;
    for (const service of examples) {
      await catalogueEditor.save(service);
    }

    const app = appForDatabase(database);
    const pageOne = await request(app).get("/api/v1/services")
      .query({ q: marker.toUpperCase(), limit: 2 }).expect(200);
    expect(pageOne.body).toEqual({
      data: [
        { slug: examples[0].slug, name: examples[0].name, description, price: { amount: "125.5", currency: "USD" } },
        { slug: examples[1].slug, name: examples[1].name, description },
      ],
      page: { nextCursor: examples[1].slug },
    });
    const pageTwo = await request(app).get("/api/v1/services")
      .query({ q: marker, limit: 2, after: pageOne.body.page.nextCursor }).expect(200);
    expect(pageTwo.body).toEqual({
      data: [{ slug: examples[2].slug, name: examples[2].name, description, price: { amount: "0", currency: "USD" } }],
      page: { nextCursor: null },
    });
    const literal = await request(app).get("/api/v1/services").query({ q: "%" }).expect(200);
    expect(literal.body.data.map((service: { slug: string }) => service.slug)).toContain(examples[0].slug);
    expect(literal.body.data.map((service: { slug: string }) => service.slug)).not.toContain(examples[1].slug);

    await catalogueEditor.save({
      slug: examples[0].slug, name: "Bridal Makeup Updated", description, published: true,
    });
    const updated = await request(app).get("/api/v1/services").query({ q: marker }).expect(200);
    expect(updated.body.data[0]).toEqual({ slug: examples[0].slug, name: "Bridal Makeup Updated", description });
    expect(updated.body.data).toHaveLength(3);
  });

  it("rejects incomplete prices at the database layer and keeps public credentials read-only", async () => {
    const slug = "invalid-price-" + randomUUID();
    await expect(editor.client.catalogueService.create({
      data: { id: randomUUID(), slug, name: "Test", description: "Test description", priceCurrency: "USD" },
    })).rejects.toThrow();

    const service = { slug, name: "Test", description: "Test description", published: false };
    await catalogueEditor.save(service);
    await expect(database.client.catalogueService.update({
      where: { slug },
      data: { published: true },
    })).rejects.toThrow();
    await expect(editor.client.catalogueService.findUnique({
      where: { slug },
      select: { published: true },
    })).resolves.toEqual({ published: false });
  });
});

async function signIn(app: ReturnType<typeof appForDatabase>) {
  const agent = request.agent(app);
  const signed = await agent.post(adminApi + "/login").set("Origin", adminOrigin).send(credentials).expect(200);
  expect(signed.headers["set-cookie"]?.[0]).toMatch(/HttpOnly.*SameSite=Strict/);
  return { agent, csrf: signed.body.data.csrf as string, cookie: signed.headers["set-cookie"]?.[0]?.split(";")[0] as string };
}

describe("PostgreSQL admin panel and website pages", () => {
  it("protects staff APIs and revokes a signed-out session", async () => {
    const app = appForDatabase(database);
    await request(app).get("/admin/").expect(404);
    await request(app).get("/admin/admin.js").expect(404);
    await request(app).get(adminApi + "/enquiries").expect(401);
    await request(app).post(adminApi + "/login").set("Origin", "https://other.example.com").send(credentials).expect(403);
    await request(app).post(adminApi + "/login").set("Origin", adminOrigin)
      .send({ ...credentials, password: "not-the-test-password" }).expect(401);

    const { agent, csrf, cookie } = await signIn(app);
    await agent.get(adminApi + "/session").expect(200);
    await agent.post(adminApi + "/logout").set("Origin", adminOrigin).expect(403);
    await agent.post(adminApi + "/logout").set({ Origin: adminOrigin, "X-CSRF-Token": csrf }).expect(204);
    await request(app).get(adminApi + "/session").set("Cookie", cookie).expect(401);
  });

  it("edits and publishes all six pages without leaking drafts", async () => {
    const app = appForDatabase(database);
    const { agent, csrf } = await signIn(app);
    const headers = { Origin: adminOrigin, "X-CSRF-Token": csrf };
    const emptyHome = await agent.get(adminApi + "/pages/home").expect(200);
    await agent.put(adminApi + "/pages/home").set(headers)
      .send({ action: "publish", version: emptyHome.body.data.version }).expect(422);
    await request(app).get("/api/v1/pages/home").expect(404);
    const pages = {
      home: { heading: "Makeup Lounge", brandIntroduction: "Site editing integration test." },
      "our-services": { heading: "Our Services", appointmentLabel: "Book an appointment" },
      "bridal-groom": { heading: "Bridal & Groom", groomLooks: "Groom looks intro." },
      "our-artists": { heading: "Artists", artists: [{ name: "Test artist", photo: { url: "https://example.com/artist.jpg", alt: "Test artist photograph" } }] },
      gallery: { heading: "Work", items: [{ title: "Sample look", category: "party", photo: { url: "https://example.com/look.jpg", alt: "Integration test look" } }] },
      contact: { heading: "Contact Us", brandAssociation: "Hair Rap by YOYO" },
    };

    for (const [key, content] of Object.entries(pages)) {
      const editorPath = adminApi + "/pages/" + key;
      const publicPath = "/api/v1/pages/" + key;
      const earlier = await agent.get(editorPath).expect(200);
      expect(earlier.body.data.schema.properties).toHaveProperty("heading");
      const saved = await agent.put(editorPath).set(headers)
        .send({ action: "save", version: earlier.body.data.version, content }).expect(200);
      await request(app).get(publicPath).expect(404);
      await agent.put(editorPath).set(headers)
        .send({ action: "publish", version: earlier.body.data.version, content }).expect(409);

      const published = await agent.put(editorPath).set(headers)
        .send({ action: "publish", version: saved.body.data.version, content }).expect(200);
      const publicPage = await request(app).get(publicPath).expect(200);
      expect(publicPage.body.data.content).toEqual(content);
      const next = await agent.put(editorPath).set(headers)
        .send({ action: "save", version: published.body.data.version, content: { heading: "New draft" } }).expect(200);
      expect((await request(app).get(publicPath).expect(200)).body.data.content).toEqual(content);
      await agent.put(editorPath).set(headers)
        .send({ action: "unpublish", version: next.body.data.version }).expect(200);
      await request(app).get(publicPath).expect(404);
    }
    await expect(database.client.sitePage.findMany({ select: { draft: true } })).rejects.toThrow();
  });

  it("manages catalogue entries, exposes featured services, and receives linked enquiries", async () => {
    const app = appForDatabase(database);
    const { agent, csrf } = await signIn(app);
    const headers = { Origin: adminOrigin, "X-CSRF-Token": csrf };
    const service = {
      slug: "admin-integration-" + randomUUID(), name: "Admin service",
      description: "Service maintained in the panel.", published: true,
    };
    await agent.put(adminApi + "/catalogue/" + service.slug).set(headers).send(service).expect(200);
    await agent.get(adminApi + "/catalogue").expect(200);
    const { body: { data: home } } = await agent.get(adminApi + "/pages/home").expect(200);
    const featured = { heading: "Home", featuredServiceSlugs: [service.slug] };
    const published = await agent.put(adminApi + "/pages/home").set(headers)
      .send({ action: "publish", version: home.version, content: featured }).expect(200);
    const homepage = await request(app).get("/api/v1/pages/home").expect(200);
    expect(homepage.body.data.featuredServices).toEqual([{
      slug: service.slug, name: service.name, description: service.description,
    }]);
    await request(app).post("/api/v1/appointment-enquiries").set("Idempotency-Key", randomUUID())
      .send({ sourcePage: "home", name: "Admin flow test", email: "admin-flow@example.com", serviceSlug: service.slug })
      .expect(201);
    const inbox = await agent.get(adminApi + "/enquiries").expect(200);
    expect(inbox.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourcePage: "home", serviceSlug: service.slug, service: { name: service.name } }),
    ]));
    await agent.put(adminApi + "/catalogue/" + service.slug).set(headers)
      .send({ ...service, published: false }).expect(200);
    expect((await request(app).get("/api/v1/pages/home").expect(200)).body.data.featuredServices).toEqual([]);
    await agent.put(adminApi + "/pages/home").set(headers)
      .send({ action: "unpublish", version: published.body.data.version }).expect(200);
  });
});

describe("PostgreSQL website operations", () => {
  it("keeps gallery uploads private until published and supports reel byte ranges", async () => {
    const app = appForDatabase(database);
    const { agent, csrf } = await signIn(app);
    const headers = { Origin: adminOrigin, "X-CSRF-Token": csrf };
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPucAAAAASUVORK5CYII=", "base64");
    const mp4Header = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");
    await request(app).post(adminApi + "/media/photo").set("Origin", adminOrigin).type("image/png").send(png).expect(401);
    await agent.post(adminApi + "/media/photo").set(headers).type("image/png").send(Buffer.from("invalid")).expect(422);
    const photo = (await agent.post(adminApi + "/media/photo").set(headers).type("image/png").send(png).expect(201)).body.data;
    const reel = (await agent.post(adminApi + "/media/reel").set(headers).type("video/mp4").send(mp4Header).expect(201)).body.data;
    await agent.get(adminApi + "/media/" + photo.id).expect(200).expect("Content-Type", /image\/png/);
    await request(app).get(photo.url).expect(404);
    await request(app).get(reel.url).expect(404);
    const editorPath = adminApi + "/pages/gallery";
    const { body: { data: gallery } } = await agent.get(editorPath).expect(200);
    const content = {
      heading: "Gallery",
      items: [
        { title: "Photo", category: "bridal", photo: { url: photo.url, alt: "A sample" } },
        { title: "Reel", category: "groom", reel: { url: reel.url } },
      ],
    };
    const draft = await agent.put(editorPath).set(headers)
      .send({ action: "save", version: gallery.version, content }).expect(200);
    await request(app).get(photo.url).expect(404);
    const published = await agent.put(editorPath).set(headers)
      .send({ action: "publish", version: draft.body.data.version, content }).expect(200);
    await request(app).get(photo.url).expect(200).expect("Cross-Origin-Resource-Policy", "cross-origin");
    await request(app).get(reel.url).set("Range", "bytes=0-7").expect(206).expect("Content-Range", /bytes 0-7/);
    await agent.put(editorPath).set(headers)
      .send({ action: "unpublish", version: published.body.data.version }).expect(200);
    await request(app).get(reel.url).expect(404);
  });

  it("takes contact queries, replays receipts, and lets admins resolve them", async () => {
    const app = appForDatabase(database);
    const { agent, csrf } = await signIn(app);
    const input = { name: "Contact test", email: "contact-test@example.com", subject: "General question", message: "Please contact me about services." };
    const endpoint = "/api/v1/contact-queries";
    const key = randomUUID();
    const result = await request(app).post(endpoint).set("Idempotency-Key", key).send(input).expect(201);
    await request(app).post(endpoint).set("Idempotency-Key", key).send(input).expect(200, result.body);
    await request(app).post(endpoint).set("Idempotency-Key", key).send({ ...input, subject: "Other" }).expect(409);
    await request(app).get(adminApi + "/contact-queries").expect(401);
    const id = result.body.data.id;
    const list = await agent.get(adminApi + "/contact-queries").expect(200);
    expect(list.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ ...input, id, resolvedAt: null })]));
    await agent.put(adminApi + "/contact-queries/" + id).set({ Origin: adminOrigin, "X-CSRF-Token": csrf }).send({ resolved: true }).expect(204);
    const resolved = await agent.get(adminApi + "/contact-queries").expect(200);
    expect(resolved.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id, resolvedAt: expect.any(String) })]));
    await expect(database.client.contactQuery.findMany({ select: { email: true } })).rejects.toThrow();
  });

  it("publishes package option prices and captures the chosen option in an appointment enquiry", async () => {
    const app = appForDatabase(database);
    const { agent, csrf } = await signIn(app);
    const slug = "package-test-" + randomUUID();
    const variants = [{ slug: "hd", label: "HD", price: { amount: "18500", currency: "INR" } }];
    await agent.put(adminApi + "/catalogue/" + slug).set({ Origin: adminOrigin, "X-CSRF-Token": csrf })
      .send({ slug, description: "Integration package.", name: "Bridal package", category: "bridal", published: true, variants })
      .expect(200);
    const services = await request(app).get("/api/v1/services").query({ category: "bridal" }).expect(200);
    expect(services.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ slug, variants })]));
    const payload = { name: "Package test", phone: "+1 202 555 0100", sourcePage: "our-services", serviceSlug: slug, serviceVariant: "hd" };
    const endpoint = "/api/v1/appointment-enquiries";
    const submission = await request(app).post(endpoint).set("Idempotency-Key", randomUUID()).send(payload).expect(201);
    await request(app).post(endpoint).set("Idempotency-Key", randomUUID()).send({ ...payload, serviceVariant: "not-listed" }).expect(422);
    const inbox = await agent.get(adminApi + "/enquiries").expect(200);
    expect(inbox.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: submission.body.data.id, serviceVariant: "hd", serviceVariantLabel: "HD" }),
    ]));
  });
});
