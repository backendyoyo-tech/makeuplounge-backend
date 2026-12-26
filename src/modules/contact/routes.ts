import { createHash, randomUUID } from "node:crypto";
import { json, Router } from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { sendProblem } from "../../common/problem.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { customerContactFields, noNullCharacter, submissionKeySchema } from "../enquiries/schema.js";

export const contactQuerySchema = z.strictObject({
  ...customerContactFields,
  subject: z.string().trim().min(1).max(140).regex(noNullCharacter),
  message: z.string().trim().min(1).max(2000).regex(noNullCharacter),
}).refine((query) => Boolean(query.email || query.phone), { message: "Enter an email address or a phone number." });

export function createContactRepository({ contactQuery }: Pick<PrismaClient, "contactQuery">) {
  return {
    async submit(query: z.output<typeof contactQuerySchema>, submissionKey: string) {
      const { name, email, phone, subject, message } = query;
      const requestFingerprint = createHash("sha256")
        .update(JSON.stringify([name, email ?? null, phone ?? null, subject, message])).digest("hex");
      const id = randomUUID();
      const result = await contactQuery.createMany({
        data: { id, submissionKey, requestFingerprint, name, email: email ?? null, phone: phone ?? null, subject, message },
        skipDuplicates: true,
      });
      if (result.count) return { id, status: 201 };
      const previous = await contactQuery.findUniqueOrThrow({
        where: { submissionKey }, select: { id: true, requestFingerprint: true },
      });
      return previous.requestFingerprint === requestFingerprint ? { id: previous.id, status: 200 } : null;
    },

    list(limit: number, after?: string) {
      return contactQuery.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, name: true, email: true, phone: true, subject: true, message: true, createdAt: true, resolvedAt: true },
        take: limit, ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      });
    },

    setResolved(id: string, resolved: boolean) {
      return contactQuery.updateMany({
        where: { id, resolvedAt: resolved ? null : { not: null } },
        data: { resolvedAt: resolved ? new Date() : null },
      });
    },
  };
}

export function contactRoutes(repository: Pick<ReturnType<typeof createContactRepository>, "submit">, rateLimit: RequestHandler) {
  const router = Router();
  router.post("/", rateLimit, json({ limit: "16kb", inflate: false }), async (request, response) => {
    if (!request.is("application/json")) {
      sendProblem(response, 415, "unsupported_media_type", "Send the contact query as JSON.");
      return;
    }
    const key = submissionKeySchema.safeParse(request.get("Idempotency-Key"));
    if (!key.success) {
      sendProblem(response, 400, "invalid_idempotency_key", "Provide a version 4 UUID as the Idempotency-Key.");
      return;
    }
    const input = contactQuerySchema.safeParse(request.body);
    if (!input.success) {
      sendProblem(response, 422, "invalid_contact_query", "Check the name, contact details, subject, and message.", input.error.issues);
      return;
    }
    const result = await repository.submit(input.data, key.data.toLowerCase());
    if (!result) {
      sendProblem(response, 409, "contact_query_conflict", "This submission key already identifies a different query.");
      return;
    }
    response.status(result.status).set("Cache-Control", "no-store").json({ data: { id: result.id } });
  });
  return router;
}
