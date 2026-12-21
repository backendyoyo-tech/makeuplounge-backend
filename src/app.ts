import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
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
}

export function createApp({ config, logger, checkReadiness, submitEnquiry, listServices }: AppDependencies) {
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
  app.use(cors({
    origin: config.CORS_ORIGINS,
    methods: ["GET", "HEAD", "OPTIONS", "POST"],
    allowedHeaders: ["Content-Type", "Idempotency-Key"],
    exposedHeaders: ["X-Request-Id", "Retry-After"],
  }));

  app.use("/health", healthRoutes(checkReadiness));
  app.use(createRateLimiter(config.RATE_LIMIT_WINDOW_MS, config.RATE_LIMIT_MAX_REQUESTS, "general"));
  app.use("/api/v1/services", catalogueRoutes(listServices));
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
