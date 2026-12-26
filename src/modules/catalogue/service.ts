import type { createCatalogueRepository } from "./repository.js";
import type { CatalogueQuery, ServicePrice, ServiceVariants } from "./schema.js";
import { serviceVariantsSchema } from "./schema.js";

interface PublicService {
  slug: string;
  name: string;
  description: string;
  category?: string;
  price?: ServicePrice;
  variants?: ServiceVariants;
}

type CatalogueRepository = Pick<ReturnType<typeof createCatalogueRepository>, "listPublished">;
type CatalogueRow = Awaited<ReturnType<CatalogueRepository["listPublished"]>>[number];

export function toPublicService(row: CatalogueRow): PublicService {
  const variants = serviceVariantsSchema.safeParse(row.variants);
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    ...(row.category ? { category: row.category } : {}),
    ...(variants.success ? { variants: variants.data } : {}),
    ...(row.priceAmount !== null && row.priceCurrency !== null
      ? { price: { amount: row.priceAmount.toFixed(), currency: row.priceCurrency } }
      : {}),
  };
}

export type ListPublicServices = (query: CatalogueQuery) => Promise<{
  data: PublicService[];
  page: { nextCursor: string | null };
}>;

export function createListPublicServices(repository: CatalogueRepository): ListPublicServices {
  return async (query) => {
    const rows = await repository.listPublished(query);
    const data = rows.slice(0, query.limit).map(toPublicService);
    return {
      data,
      page: { nextCursor: rows.length > query.limit ? data[query.limit - 1]?.slug ?? null : null },
    };
  };
}
