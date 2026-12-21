import type { ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { sendProblem } from "../common/problem.js";

const bodyErrors = new Map<string, [number, string, string]>([
  ["entity.parse.failed", [400, "invalid_json", "Send a valid JSON request body."]],
  ["entity.too.large", [413, "request_too_large", "The request body exceeds the allowed size."]],
  ["encoding.unsupported", [415, "unsupported_encoding", "Send an uncompressed JSON request."]],
  ["charset.unsupported", [415, "unsupported_encoding", "Send a JSON request encoded as UTF-8."]],
  ["request.size.invalid", [400, "invalid_request_body", "The request body size does not match its headers."]],
  ["request.aborted", [400, "invalid_request_body", "The request body was incomplete."]],
]);

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _request, response, _next): void => {
    if (response.headersSent) {
      logger.warn({ requestId: response.get("X-Request-Id") }, "HTTP error after response started");
      response.destroy();
      return;
    }
    if (error instanceof Error && "type" in error && typeof error.type === "string") {
      const problem = bodyErrors.get(error.type);
      if (problem) {
        sendProblem(response, ...problem);
        return;
      }
    }
    logger.error({ requestId: response.get("X-Request-Id") }, "Unhandled HTTP request error");
    sendProblem(response, 500, "internal_error", "The request could not be completed.");
  };
}
