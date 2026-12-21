import type { ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { sendProblem } from "../common/problem.js";

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (_error: unknown, _request, response, _next): void => {
    logger.error({ requestId: response.get("X-Request-Id") }, "Unhandled HTTP request error");
    if (response.headersSent) {
      response.destroy();
      return;
    }
    sendProblem(response, 500, "internal_error", "The request could not be completed.");
  };
}
