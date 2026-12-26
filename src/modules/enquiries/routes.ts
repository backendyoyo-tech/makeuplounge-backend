import { json, Router } from "express";
import type { RequestHandler } from "express";
import { sendProblem } from "../../common/problem.js";
import { enquirySchema, submissionKeySchema } from "./schema.js";
import type { SubmitEnquiry } from "./service.js";

const requireJson: RequestHandler = (request, response, next) => {
  const mediaType = request.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    sendProblem(response, 415, "unsupported_media_type", "Send an application/json request.");
    return;
  }
  next();
};

export function enquiryRoutes(submitEnquiry: SubmitEnquiry, limitSubmissions: RequestHandler): Router {
  const router = Router();

  router.post("/", limitSubmissions, requireJson, json({ limit: "16kb", inflate: false }), async (request, response) => {
    const key = submissionKeySchema.safeParse(request.get("Idempotency-Key"));
    if (!key.success) {
      sendProblem(response, 400, "invalid_idempotency_key", "Provide a version 4 UUID as the Idempotency-Key.");
      return;
    }

    const input = enquirySchema.safeParse(request.body);
    if (!input.success) {
      sendProblem(response, 422, "invalid_enquiry", "Check the enquiry fields and provide an email or phone number.", input.error.issues);
      return;
    }

    const result = await submitEnquiry(input.data, key.data.toLowerCase());
    if (result.outcome === "conflict") {
      sendProblem(response, 409, "enquiry_submission_conflict", "This submission key already identifies a different enquiry.");
      return;
    }
    if (result.outcome === "service_unavailable") {
      sendProblem(response, 422, "service_unavailable", "The selected service or option is currently unavailable.");
      return;
    }

    response
      .status(result.outcome === "created" ? 201 : 200)
      .set("Cache-Control", "no-store")
      .json({ data: { id: result.id } });
  });

  return router;
}
