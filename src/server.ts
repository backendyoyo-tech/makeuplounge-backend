import { createServer } from "node:http";
import { createApp } from "./app.js";
import { createLogger } from "./common/logger.js";
import { EnvironmentError, loadEnvironment } from "./config/environment.js";
import { createDatabase } from "./database/client.js";
import { createRateLimiter } from "./middlewares/rate-limiting.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { createAdminSessions } from "./modules/admin/sessions.js";
import { createCatalogueRepository } from "./modules/catalogue/repository.js";
import { createListPublicServices } from "./modules/catalogue/service.js";
import { contactRoutes, createContactRepository } from "./modules/contact/routes.js";
import { createEnquiryRepository } from "./modules/enquiries/repository.js";
import { createSubmitEnquiry } from "./modules/enquiries/service.js";
import { adminMediaRoutes, publicMediaRoutes } from "./modules/media/routes.js";
import { createMediaStorage } from "./modules/media/storage.js";
import { createSiteContentRepository } from "./modules/site-content/repository.js";
import { publicPageRoutes } from "./modules/site-content/routes.js";

function main(): void {
  const config = loadEnvironment();
  const logger = createLogger(config.LOG_LEVEL);
  const database = createDatabase(config, logger);
  const catalogue = createCatalogueRepository(database.client);
  const media = createMediaStorage(config.MEDIA_DIRECTORY);
  const adminDatabase = config.ADMIN_DATABASE_URL
    ? createDatabase({ ...config, DATABASE_URL: config.ADMIN_DATABASE_URL }, logger)
    : undefined;
  let stopping = false;

  const app = createApp({
    config,
    logger,
    listServices: createListPublicServices(catalogue),
    submitEnquiry: createSubmitEnquiry(createEnquiryRepository(database.client), catalogue.findPublishedSelection),
    pages: publicPageRoutes(createSiteContentRepository(database.client), catalogue),
    media: publicMediaRoutes(database.client, media),
    contact: contactRoutes(createContactRepository(database.client), createRateLimiter(
      config.ENQUIRY_RATE_LIMIT_WINDOW_MS, config.ENQUIRY_RATE_LIMIT_MAX_REQUESTS, "contact-queries",
    )),
    ...(adminDatabase ? {
      admin: adminRoutes({
        origin: config.ADMIN_ORIGIN,
        sessions: createAdminSessions(adminDatabase.client),
        content: createSiteContentRepository(adminDatabase.client),
        catalogue: createCatalogueRepository(adminDatabase.client),
        enquiries: createEnquiryRepository(adminDatabase.client),
        contacts: createContactRepository(adminDatabase.client),
        media: adminMediaRoutes(adminDatabase.client, media),
      }),
    } : {}),
    checkReadiness: async () => {
      if (stopping) {
        return false;
      }
      const ready = await database.checkReadiness();
      return ready && !stopping;
    },
  });
  const server = createServer({
    headersTimeout: 10_000,
    requestTimeout: 180_000,
    keepAliveTimeout: 5_000,
  }, app);

  async function shutdown(reason: string, exitCode: number): Promise<void> {
    if (stopping) {
      return;
    }
    stopping = true;
    process.exitCode = exitCode;
    logger.info({ reason }, "Stopping HTTP server");

    const deadline = setTimeout(() => {
      logger.error("Graceful shutdown deadline exceeded");
      process.exit(1);
    }, config.SHUTDOWN_TIMEOUT_MS);
    deadline.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error && (error as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING") {
            reject(error);
            return;
          }
          resolve();
        });
      });
    } catch {
      logger.error("HTTP server close failed");
      process.exitCode = 1;
    } finally {
      try {
        await Promise.all([database.disconnect(), adminDatabase?.disconnect()]);
      } catch {
        logger.error("PostgreSQL disconnect failed");
        process.exitCode = 1;
      }
      clearTimeout(deadline);
    }
  }

  process.on("SIGINT", () => { void shutdown("SIGINT", 0); });
  process.on("SIGTERM", () => { void shutdown("SIGTERM", 0); });
  server.on("error", (error: NodeJS.ErrnoException) => {
    logger.error({ code: error.code }, "HTTP server error");
    void shutdown("server_error", 1);
  });
  server.listen(config.PORT, config.HOST, () => {
    logger.info({ host: config.HOST, port: config.PORT }, "HTTP server listening");
  });
}

try {
  main();
} catch (error) {
  const logger = createLogger();
  if (error instanceof EnvironmentError) {
    logger.fatal({ fields: error.fields }, error.message);
  } else {
    logger.fatal("Backend startup failed");
  }
  process.exitCode = 1;
}
