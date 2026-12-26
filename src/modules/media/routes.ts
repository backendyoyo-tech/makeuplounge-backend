import { Router } from "express";
import type { NextFunction, Response } from "express";
import { z } from "zod";
import { sendProblem } from "../../common/problem.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { UploadError, mediaFormats } from "./storage.js";
import type { createMediaStorage } from "./storage.js";

type Storage = ReturnType<typeof createMediaStorage>;
type Files = Pick<PrismaClient, "siteMedia">;
const kindSchema = z.enum(["photo", "reel"]);
const idSchema = z.uuid({ version: "v4" });

function sendFile(response: Response, next: NextFunction, root: string, media: { id: string; mimeType: string; kind: string }, isPublic: boolean) {
  const allowed = kindSchema.safeParse(media.kind);
  if (!allowed.success || !(mediaFormats[allowed.data] as readonly string[]).includes(media.mimeType)) {
    sendProblem(response, 404, "media_not_found", "This media is unavailable.");
    return;
  }
  response.type(media.mimeType);
  if (isPublic) response.set("Cross-Origin-Resource-Policy", "cross-origin");
  response.sendFile(media.id, { root, cacheControl: false, dotfiles: "deny" }, (error) => {
    if (!error) return;
    if (!response.headersSent && "code" in error && error.code === "ENOENT") {
      sendProblem(response, 404, "media_not_found", "This media is unavailable.");
    } else if (!response.headersSent && "status" in error && error.status === 416) {
      sendProblem(response, 416, "invalid_media_range", "The requested media range is unavailable.");
    } else {
      next(error);
    }
  });
}

export function publicMediaRoutes({ siteMedia }: Files, storage: Storage): Router {
  const router = Router();
  router.get("/:id", async (request, response, next) => {
    const id = idSchema.safeParse(request.params.id);
    const media = id.success ? await siteMedia.findUnique({
      where: { id: id.data, publications: { some: {} } },
      select: { id: true, kind: true, mimeType: true },
    }) : null;
    if (!media) {
      sendProblem(response, 404, "media_not_found", "This media is unavailable.");
      return;
    }
    response.set("Cache-Control", "public, no-cache");
    sendFile(response, next, storage.root, media, true);
  });
  return router;
}

export function adminMediaRoutes({ siteMedia }: Files, storage: Storage): Router {
  const router = Router();
  router.post("/:kind", async (request, response) => {
    const kind = kindSchema.safeParse(request.params.kind);
    if (!kind.success) {
      sendProblem(response, 422, "unknown_media_kind", "Choose a photo or reel upload.");
      return;
    }
    try {
      const media = await storage.store(request, kind.data);
      try {
        await siteMedia.create({ data: media, select: { id: true } });
      } catch (error) {
        await storage.remove(media.id);
        throw error;
      }
      response.status(201).json({ data: { ...media, url: "/media/" + media.id } });
    } catch (error) {
      if (!(error instanceof UploadError)) throw error;
      if (!response.writableEnded && !response.destroyed) sendProblem(response, error.status, error.code, error.message);
    }
  });
  router.get("/:id", async (request, response, next) => {
    const id = idSchema.safeParse(request.params.id);
    const media = id.success ? await siteMedia.findUnique({
      where: { id: id.data }, select: { id: true, kind: true, mimeType: true },
    }) : null;
    if (!media) {
      sendProblem(response, 404, "media_not_found", "This media is unavailable.");
      return;
    }
    sendFile(response, next, storage.root, media, false);
  });
  return router;
}
