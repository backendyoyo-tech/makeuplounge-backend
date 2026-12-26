import { Router } from "express";
import { sendProblem } from "../../common/problem.js";
import type { createCatalogueRepository } from "../catalogue/repository.js";
import { toPublicService } from "../catalogue/service.js";
import type { createSiteContentRepository } from "./repository.js";
import { pageKey, pageSchemas } from "./schema.js";

type PublicContent = Pick<ReturnType<typeof createSiteContentRepository>, "getPublished">;

export function publicPageRoutes(
  content: PublicContent,
  catalogue: Pick<ReturnType<typeof createCatalogueRepository>, "listFeatured">,
): Router {
  const router = Router();
  router.get("/:page", async (request, response) => {
    const page = pageKey.safeParse(request.params.page);
    const result = page.success ? await content.getPublished(page.data) : null;
    if (!page.success || !result?.published || !result.publishedAt) {
      sendProblem(response, 404, "page_not_published", "This page has no published content.");
      return;
    }
    if (page.data === "home") {
      const home = pageSchemas.home.parse(result.published);
      const slugs = home.featuredServiceSlugs ?? [];
      const services = slugs.length ? await catalogue.listFeatured(slugs) : [];
      const bySlug = new Map(services.map((service) => [service.slug, toPublicService(service)]));
      const featuredServices = slugs.flatMap((slug) => {
        const service = bySlug.get(slug);
        return service ? [service] : [];
      });
      response.json({ data: { page: page.data, content: home, featuredServices, publishedAt: result.publishedAt } });
      return;
    }
    response.json({ data: { page: page.data, content: result.published, publishedAt: result.publishedAt } });
  });
  return router;
}
