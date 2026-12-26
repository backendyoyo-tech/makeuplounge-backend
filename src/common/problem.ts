import { STATUS_CODES } from "node:http";
import type { Response } from "express";

interface FieldIssue {
  path: readonly PropertyKey[];
  message: string;
}

export function sendProblem(
  response: Response,
  status: number,
  code: string,
  detail: string,
  issues?: readonly FieldIssue[],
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
      ...(issues?.length ? {
        errors: issues.map((issue) => ({
          path: issue.path.map(String).join(".") || "_form",
          message: issue.message,
        })),
      } : {}),
    });
}
