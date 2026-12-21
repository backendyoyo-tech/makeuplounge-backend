import { createHash, randomUUID } from "node:crypto";
import type { createEnquiryRepository } from "./repository.js";
import type { EnquiryInput } from "./schema.js";

type SubmissionResult =
  | { outcome: "created" | "replayed"; id: string }
  | { outcome: "conflict" }
  | { outcome: "service_unavailable" };
type SubmissionRepository = Pick<ReturnType<typeof createEnquiryRepository>, "insert" | "findSubmission">;

export type SubmitEnquiry = (input: EnquiryInput, submissionKey: string) => Promise<SubmissionResult>;

export function createSubmitEnquiry(
  repository: SubmissionRepository,
  findPublishedServiceId: (slug: string) => Promise<string | null>,
): SubmitEnquiry {
  return async (input, submissionKey) => {
    const id = randomUUID();
    // Keep field order explicit so retry matching is independent of JSON key order.
    const requestFingerprint = createHash("sha256").update(JSON.stringify([
      input.name, input.email ?? null, input.phone ?? null, input.sourcePage,
      input.serviceSlug ?? null, input.message ?? null,
    ])).digest("hex");

    const serviceId = input.serviceSlug === undefined ? null : await findPublishedServiceId(input.serviceSlug);
    const unavailableService = input.serviceSlug !== undefined && serviceId === null;

    if (!unavailableService && await repository.insert({ ...input, id, submissionKey, requestFingerprint, serviceId })) {
      return { outcome: "created", id };
    }

    const existing = await repository.findSubmission(submissionKey);
    if (!existing) {
      if (unavailableService) {
        return { outcome: "service_unavailable" };
      }
      throw new Error("Conflicting enquiry insert has no matching submission key");
    }
    return existing.requestFingerprint === requestFingerprint
      ? { outcome: "replayed", id: existing.id }
      : { outcome: "conflict" };
  };
}
