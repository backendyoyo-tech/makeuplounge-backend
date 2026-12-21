import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { CatalogueEntry, CatalogueQuery } from "./schema.js";

export function createCatalogueRepository(client: Pick<PrismaClient, "catalogueService">) {
  return {
    listPublished({ limit, after, q }: CatalogueQuery) {
      const contains = q?.replace(/[\\%_]/g, "\\$&");
      return client.catalogueService.findMany({
        where: {
          published: true,
          ...(after === undefined ? {} : { slug: { gt: after } }),
          ...(contains === undefined ? {} : {
            OR: [
              { name: { contains, mode: "insensitive" } },
              { description: { contains, mode: "insensitive" } },
            ],
          }),
        },
        select: { slug: true, name: true, description: true, priceAmount: true, priceCurrency: true },
        orderBy: { slug: "asc" },
        take: limit + 1,
      });
    },

    async findPublishedId(slug: string): Promise<string | null> {
      const service = await client.catalogueService.findUnique({
        where: { slug, published: true },
        select: { id: true },
      });
      return service?.id ?? null;
    },

    save({ slug, name, description, price, published }: CatalogueEntry) {
      const data = {
        name, description, published,
        priceAmount: price?.amount ?? null,
        priceCurrency: price?.currency ?? null,
      };
      return client.catalogueService.upsert({
        where: { slug },
        create: { id: randomUUID(), slug, ...data },
        update: data,
        select: { slug: true, name: true, published: true },
      });
    },
  };
}
