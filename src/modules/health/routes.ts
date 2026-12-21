import { Router } from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { sendProblem } from "../../common/problem.js";

const probeQuery = z.strictObject({});

const validateProbe: RequestHandler = (request, response, next) => {
  if (!probeQuery.safeParse(request.query).success) {
    sendProblem(response, 400, "invalid_query", "This endpoint accepts no query parameters.");
    return;
  }
  response.set("Cache-Control", "no-store");
  next();
};

export function healthRoutes(checkReadiness: () => Promise<boolean>): Router {
  const router = Router();

  router.get("/live", validateProbe, (_request, response) => {
    response.json({ status: "ok" });
  });

  router.get("/ready", validateProbe, async (_request, response) => {
    if (await checkReadiness()) {
      response.json({ status: "ok" });
      return;
    }
    response.status(503).json({ status: "unavailable" });
  });

  return router;
}
