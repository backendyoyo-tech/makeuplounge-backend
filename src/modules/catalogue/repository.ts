import { randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { CatalogueEntry, CatalogueQuery } from "./schema.js";
import { serviceVariantsSchema } from "./schema.js";

const publicFields = {
  slug: true, name: true, description: true, category: true, priceAmount: true, priceCurrency: true, variants: true,
} as const;

function catalogueData({ name, description, category, price, variants, published }: CatalogueEntry) {
  return {
    name, description, published, category: category ?? null,
    priceAmount: price?.amount ?? null,
    priceCurrency: price?.currency ?? null,
    variants: variants ?? Prisma.DbNull,
  };
}

export function createCatalogueRepository(client: Pick<PrismaClient, "catalogueService">) {
  return {
    listPublished({ limit, after, q, category }: CatalogueQuery) {
      const contains = q?.replace(/[\\%_]/g, "\\$&");
      return client.catalogueService.findMany({
        where: {
          published: true,
          ...(category === undefined ? {} : { category }),
          ...(after === undefined ? {} : { slug: { gt: after } }),
          ...(contains === undefined ? {} : {
            OR: [
              { name: { contains, mode: "insensitive" } },
              { description: { contains, mode: "insensitive" } },
            ],
          }),
        },
        select: publicFields,
        orderBy: { slug: "asc" },
        take: limit + 1,
      });
    },

    async findPublishedSelection(slug: string, variant?: string) {
      const service = await client.catalogueService.findUnique({
        where: { slug, published: true },
        select: { id: true, variants: true },
      });
      if (!service) return null;
      if (!variant) return { id: service.id, variantLabel: null };
      const variants = serviceVariantsSchema.safeParse(service.variants);
      const option = variants.success ? variants.data.find((item) => item.slug === variant) : undefined;
      return option ? { id: service.id, variantLabel: option.label } : null;
    },

    listForAdmin(limit: number, after?: string) {
      return client.catalogueService.findMany({
        where: after === undefined ? {} : { slug: { gt: after } },
        select: { ...publicFields, published: true },
        orderBy: { slug: "asc" },
        take: limit,
      });
    },

    listFeatured(slugs: string[]) {
      return client.catalogueService.findMany({
        where: { published: true, slug: { in: slugs } },
        select: publicFields,
      });
    },

    save(entry: CatalogueEntry) {
      const { slug } = entry;
      const data = catalogueData(entry);
      return client.catalogueService.upsert({
        where: { slug },
        create: { id: randomUUID(), slug, ...data },
        update: data,
        select: { slug: true, name: true, published: true },
      });
    },

    importNew(entries: CatalogueEntry[]) {
      return client.catalogueService.createMany({
        data: entries.map((entry) => ({ id: randomUUID(), slug: entry.slug, ...catalogueData(entry) })),
        skipDuplicates: true,
      });
    },
  };
}
