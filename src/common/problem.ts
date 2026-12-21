import { STATUS_CODES } from "node:http";
import type { Response } from "express";

export function sendProblem(
  response: Response,
  status: number,
  code: string,
  detail: string,
): void {
  response
    .status(status)
    .set("Cache-Control", "no-store")
    .type("application/problem+json")
    .json({
      type: "about:blank",
      title: STATUS_CODES[status],
      status,
      code,
      detail,
      requestId: response.get("X-Request-Id"),
    });
}
