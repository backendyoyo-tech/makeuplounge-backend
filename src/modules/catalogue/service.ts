import type { createCatalogueRepository } from "./repository.js";
import type { CatalogueQuery, ServicePrice } from "./schema.js";

interface PublicService {
  slug: string;
  name: string;
  description: string;
  price?: ServicePrice;
}

type CatalogueRepository = Pick<ReturnType<typeof createCatalogueRepository>, "listPublished">;

export type ListPublicServices = (query: CatalogueQuery) => Promise<{
  data: PublicService[];
  page: { nextCursor: string | null };
}>;

export function createListPublicServices(repository: CatalogueRepository): ListPublicServices {
  return async (query) => {
    const rows = await repository.listPublished(query);
    const data = rows.slice(0, query.limit).map((row): PublicService => ({
      slug: row.slug,
      name: row.name,
      description: row.description,
      ...(row.priceAmount !== null && row.priceCurrency !== null
        ? { price: { amount: row.priceAmount.toFixed(), currency: row.priceCurrency } }
        : {}),
    }));
    return {
      data,
      page: { nextCursor: rows.length > query.limit ? data[query.limit - 1]?.slug ?? null : null },
    };
  };
}
