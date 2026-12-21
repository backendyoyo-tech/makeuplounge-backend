import { createServer } from "node:http";
import { createApp } from "./app.js";
import { createLogger } from "./common/logger.js";
import { EnvironmentError, loadEnvironment } from "./config/environment.js";
import { createDatabase } from "./database/client.js";
import { createCatalogueRepository } from "./modules/catalogue/repository.js";
import { createListPublicServices } from "./modules/catalogue/service.js";
import { createEnquiryRepository } from "./modules/enquiries/repository.js";
import { createSubmitEnquiry } from "./modules/enquiries/service.js";

function main(): void {
  const config = loadEnvironment();
  const logger = createLogger(config.LOG_LEVEL);
  const database = createDatabase(config, logger);
  const catalogue = createCatalogueRepository(database.client);
  let stopping = false;

  const app = createApp({
    config,
    logger,
    listServices: createListPublicServices(catalogue),
    submitEnquiry: createSubmitEnquiry(createEnquiryRepository(database.client), catalogue.findPublishedId),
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
    requestTimeout: 15_000,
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
        await database.disconnect();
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
