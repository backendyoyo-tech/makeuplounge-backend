import { Router } from "express";
import { sendProblem } from "../../common/problem.js";
import { catalogueQuerySchema } from "./schema.js";
import type { ListPublicServices } from "./service.js";

export function catalogueRoutes(listServices: ListPublicServices): Router {
  const router = Router();

  router.get("/", async (request, response) => {
    const query = catalogueQuerySchema.safeParse(request.query);
    if (!query.success) {
      sendProblem(response, 400, "invalid_catalogue_query", "Check the search term, page size, or cursor.");
      return;
    }

    response.json(await listServices(query.data));
  });

  return router;
}
