import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import type { Request, Router } from "express";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "./common/openapi.js";
import { sendProblem } from "./common/problem.js";
import type { Environment } from "./config/environment.js";
import { errorHandler } from "./middlewares/errors.js";
import { createRateLimiter } from "./middlewares/rate-limiting.js";
import { requestLogging } from "./middlewares/request-logging.js";
import { catalogueRoutes } from "./modules/catalogue/routes.js";
import type { ListPublicServices } from "./modules/catalogue/service.js";
import { enquiryRoutes } from "./modules/enquiries/routes.js";
import type { SubmitEnquiry } from "./modules/enquiries/service.js";
import { healthRoutes } from "./modules/health/routes.js";

interface AppDependencies {
  config: Environment;
  logger: Logger;
  checkReadiness: () => Promise<boolean>;
  submitEnquiry: SubmitEnquiry;
  listServices: ListPublicServices;
  pages?: Router;
  admin?: Router;
  media?: Router;
  contact?: Router;
}

export function createApp({ config, logger, checkReadiness, submitEnquiry, listServices, pages, admin, media, contact }: AppDependencies) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY.length > 0 ? config.TRUST_PROXY : false);
  app.use(requestLogging(logger));
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: config.NODE_ENV === "production" ? [] : null,
      },
    },
    ...(config.NODE_ENV === "production" ? {} : { strictTransportSecurity: false }),
  }));
  const publicCors: cors.CorsOptions = {
    origin: config.CORS_ORIGINS,
    methods: ["GET", "HEAD", "OPTIONS", "POST"],
    allowedHeaders: ["Content-Type", "Idempotency-Key"],
    exposedHeaders: ["X-Request-Id", "Retry-After"],
  };
  app.use(cors<Request>((request, callback) => {
    const adminPath = /^\/api\/v1\/admin(?:\/|$)/i.test(request.path);
    if (!adminPath) {
      callback(null, publicCors);
      return;
    }
    const origin = request.get("Origin");
    callback(null, admin && origin && origin === config.ADMIN_ORIGIN ? {
      origin,
      credentials: true,
      methods: ["GET", "HEAD", "OPTIONS", "POST", "PUT"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token", "Range"],
      exposedHeaders: ["X-Request-Id", "Retry-After", "Content-Range", "Accept-Ranges"],
    } : { origin: false });
  }));

  app.use("/health", healthRoutes(checkReadiness));
  app.use(createRateLimiter(config.RATE_LIMIT_WINDOW_MS, config.RATE_LIMIT_MAX_REQUESTS, "general"));
  app.use("/api/v1/services", catalogueRoutes(listServices));
  if (pages) app.use("/api/v1/pages", pages);
  if (media) app.use("/media", media);
  if (contact) app.use("/api/v1/contact-queries", contact);
  if (admin) app.use("/api/v1/admin", admin);
  app.use("/api/v1/appointment-enquiries", enquiryRoutes(
    submitEnquiry,
    createRateLimiter(
      config.ENQUIRY_RATE_LIMIT_WINDOW_MS, config.ENQUIRY_RATE_LIMIT_MAX_REQUESTS, "appointment-enquiries",
    ),
  ));

  if (config.ENABLE_API_DOCS) {
    app.get("/openapi.json", (_request, response) => {
      response.json(openApiDocument);
    });
    app.use("/docs", swaggerUi.serve, swaggerUi.setup(null, {
      swaggerOptions: { url: "/openapi.json", validatorUrl: null },
    }));
  }

  app.use((_request, response) => {
    sendProblem(response, 404, "route_not_found", "The requested route does not exist.");
  });
  app.use(errorHandler(logger));
  return app;
}
