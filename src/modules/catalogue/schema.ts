import { z } from "zod";

const noNullCharacter = /^[^\u0000]*$/u;

export const serviceSlugSchema = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const catalogueCategorySchema = z.enum(["bridal", "side-bride", "pre-bride", "groom", "pre-groom", "other"]);
const amount = z.string().regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/);
export const servicePriceSchema = z.strictObject({
  amount,
  currency: z.string().regex(/^[A-Z]{3}$/),
});

const variantLabel = z.string().trim().min(1).max(120).regex(noNullCharacter);
export const serviceVariantsSchema = z.array(z.strictObject({
  slug: serviceSlugSchema.meta({ title: "Option key" }),
  label: variantLabel.meta({ title: "Option label" }),
  price: servicePriceSchema.meta({ title: "Option price" }),
  breakdown: z.array(z.strictObject({
    label: variantLabel.meta({ title: "Treatment" }),
    amount: amount.meta({ title: "Listed amount" }),
  })).max(30).meta({ title: "Package price breakdown" }).optional(),
})).min(1).max(20).refine((variants) => new Set(variants.map((variant) => variant.slug)).size === variants.length)
  .meta({ title: "Service options and pricing" });

export const catalogueEntrySchema = z.strictObject({
  slug: serviceSlugSchema,
  name: z.string().trim().min(1).max(120).regex(noNullCharacter),
  description: z.string().trim().min(1).max(2000).regex(noNullCharacter),
  category: catalogueCategorySchema.optional(),
  price: servicePriceSchema.optional(),
  variants: serviceVariantsSchema.optional(),
  published: z.boolean(),
}).refine((service) => !(service.price && service.variants), { message: "Use a single price or option prices." });

export const catalogueQuerySchema = z.strictObject({
  limit: z.string().regex(/^[1-9][0-9]{0,2}$/).transform(Number).pipe(z.number().max(100)).default(24),
  after: serviceSlugSchema.optional(),
  q: z.string().trim().min(1).max(100).regex(noNullCharacter).optional(),
  category: catalogueCategorySchema.optional(),
});

export type CatalogueEntry = z.output<typeof catalogueEntrySchema>;
export type CatalogueQuery = z.output<typeof catalogueQuerySchema>;
export type ServicePrice = z.output<typeof servicePriceSchema>;
export type ServiceVariants = z.output<typeof serviceVariantsSchema>;
