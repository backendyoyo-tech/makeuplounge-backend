import { z } from "zod";

export const enquirySourcePages = [
  "home", "our-services", "bridal-groom", "our-artists", "gallery", "contact",
] as const;

const phonePattern = /^\+?[0-9(). -]+$/;
const noNullCharacter = /^[^\u0000]*$/u;

export const enquirySchema = z.strictObject({
  name: z.string().trim().min(1).max(100).regex(noNullCharacter),
  email: z.string().trim().max(254).pipe(z.email()).optional(),
  phone: z.string().trim().max(40).regex(phonePattern).refine((value) => {
    const digits = value.replace(/[^0-9]/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }).optional(),
  sourcePage: z.enum(enquirySourcePages),
  serviceSlug: z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  message: z.string().trim().min(1).max(2000).regex(noNullCharacter).optional(),
}).refine(
  (enquiry) => Boolean(enquiry.email || enquiry.phone),
  { message: "Enter an email address or a phone number." },
);

export const submissionKeySchema = z.uuid({ version: "v4" });
export type EnquiryInput = z.output<typeof enquirySchema>;
