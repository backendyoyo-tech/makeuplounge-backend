import { z } from "zod";
import { serviceSlugSchema } from "../catalogue/schema.js";

export const enquirySourcePages = [
  "home", "our-services", "bridal-groom", "our-artists", "gallery", "contact",
] as const;

const phonePattern = /^\+?[0-9(). -]+$/;
export const noNullCharacter = /^[^\u0000]*$/u;

export const customerContactFields = {
  name: z.string().trim().min(1).max(100).regex(noNullCharacter),
  email: z.string().trim().max(254).pipe(z.email()).optional(),
  phone: z.string().trim().max(40).regex(phonePattern).refine((value) => {
    const digits = value.replace(/[^0-9]/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }).optional(),
};

export const enquirySchema = z.strictObject({
  ...customerContactFields,
  sourcePage: z.enum(enquirySourcePages),
  serviceSlug: serviceSlugSchema.optional(),
  serviceVariant: serviceSlugSchema.optional(),
  message: z.string().trim().min(1).max(2000).regex(noNullCharacter).optional(),
}).refine(
  (enquiry) => Boolean(enquiry.email || enquiry.phone),
  { message: "Enter an email address or a phone number." },
).refine((enquiry) => enquiry.serviceVariant === undefined || enquiry.serviceSlug !== undefined, {
  path: ["serviceVariant"], message: "Select a service before selecting an option.",
});

export const submissionKeySchema = z.uuid({ version: "v4" });
export type EnquiryInput = z.output<typeof enquirySchema>;
