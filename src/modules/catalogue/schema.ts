import { z } from "zod";

const noNullCharacter = /^[^\u0000]*$/u;

export const serviceSlugSchema = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const servicePriceSchema = z.strictObject({
  amount: z.string().regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export const catalogueEntrySchema = z.strictObject({
  slug: serviceSlugSchema,
  name: z.string().trim().min(1).max(120).regex(noNullCharacter),
  description: z.string().trim().min(1).max(2000).regex(noNullCharacter),
  price: servicePriceSchema.optional(),
  published: z.boolean(),
});

export const catalogueQuerySchema = z.strictObject({
  limit: z.string().regex(/^[1-9][0-9]{0,2}$/).transform(Number).pipe(z.number().max(100)).default(24),
  after: serviceSlugSchema.optional(),
  q: z.string().trim().min(1).max(100).regex(noNullCharacter).optional(),
});

export type CatalogueEntry = z.output<typeof catalogueEntrySchema>;
export type CatalogueQuery = z.output<typeof catalogueQuerySchema>;
export type ServicePrice = z.output<typeof servicePriceSchema>;
