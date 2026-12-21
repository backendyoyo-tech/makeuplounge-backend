import { rateLimit } from "express-rate-limit";
import { sendProblem } from "../common/problem.js";

export function createRateLimiter(windowMs: number, limit: number, identifier: string) {
  return rateLimit({
    windowMs,
    limit,
    identifier,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      sendProblem(response, 429, "rate_limited", "Try again after the indicated delay.");
    },
  });
}
