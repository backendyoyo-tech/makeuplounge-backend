import type { PrismaClient } from "../../generated/prisma/client.js";
import type { EnquiryInput } from "./schema.js";

type EnquiryRecord = {
  id: string;
  submissionKey: string;
  requestFingerprint: string;
  serviceId: string | null;
  serviceVariantLabel: string | null;
} & EnquiryInput;

export function createEnquiryRepository(client: Pick<PrismaClient, "appointmentEnquiry">) {
  return {
    async insert(enquiry: EnquiryRecord): Promise<boolean> {
      const result = await client.appointmentEnquiry.createMany({
        data: {
          ...enquiry,
          email: enquiry.email ?? null,
          phone: enquiry.phone ?? null,
          serviceSlug: enquiry.serviceSlug ?? null,
          serviceVariant: enquiry.serviceVariant ?? null,
          message: enquiry.message ?? null,
        },
        skipDuplicates: true,
      });
      return result.count === 1;
    },

    findSubmission(submissionKey: string) {
      return client.appointmentEnquiry.findUnique({
        where: { submissionKey },
        select: { id: true, requestFingerprint: true },
      });
    },

    list(limit: number, after?: string) {
      return client.appointmentEnquiry.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          sourcePage: true,
          serviceSlug: true,
          serviceVariant: true,
          serviceVariantLabel: true,
          service: { select: { name: true } },
          message: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit,
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      });
    },
  };
}
