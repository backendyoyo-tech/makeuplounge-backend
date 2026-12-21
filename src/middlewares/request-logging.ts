import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { RequestHandler } from "express";
import type { Logger } from "pino";

export function requestLogging(logger: Logger): RequestHandler {
  return (request, response, next) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    response.set("X-Request-Id", requestId);

    response.once("close", () => {
      const completed = response.writableFinished;
      const context = {
        requestId,
        method: request.method,
        statusCode: completed ? response.statusCode : undefined,
        durationMs: Math.round(performance.now() - startedAt),
      };
      if (completed) {
        logger.info(context, "HTTP request completed");
      } else {
        logger.warn(context, "HTTP request connection closed before response completed");
      }
    });

    next();
  };
}
