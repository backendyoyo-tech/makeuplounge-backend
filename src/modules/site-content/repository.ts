import { Prisma } from "../../generated/prisma/client.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { mediaPathPattern } from "../media/storage.js";
import type { PageKey } from "./schema.js";

function collectMedia(value: unknown): { id: string; kind: "photo" | "reel" }[] {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap(collectMedia);
  const nested = Object.values(value).flatMap(collectMedia);
  if ("url" in value && typeof value.url === "string") {
    const id = mediaPathPattern.exec(value.url)?.[1];
    if (id) nested.push({ id, kind: "alt" in value ? "photo" : "reel" });
  }
  return nested;
}

export function createSiteContentRepository(client: Pick<PrismaClient, "sitePage" | "$transaction">) {
  return {
    getPublished(key: PageKey) {
      return client.sitePage.findUnique({
        where: { key },
        select: { published: true, publishedAt: true },
      });
    },
    getDraft(key: PageKey) {
      return client.sitePage.findUniqueOrThrow({
        where: { key },
        select: { version: true, draft: true, publishedAt: true, updatedAt: true, updatedBy: true },
      });
    },
    update(key: PageKey, version: number, action: "save" | "publish" | "unpublish", editor: string, content?: Prisma.InputJsonObject) {
      const change = action === "unpublish"
        ? { published: Prisma.DbNull, publishedAt: null }
        : { draft: content ?? {}, ...(action === "publish" ? { published: content ?? {}, publishedAt: new Date() } : {}) };
      const refs = collectMedia(content);
      const ids = [...new Set(refs.map(({ id }) => id))];
      return client.$transaction(async (transaction) => {
        if (ids.length) {
          const assets = await transaction.siteMedia.findMany({
            where: { id: { in: ids } }, select: { id: true, kind: true },
          });
          const kinds = new Map(assets.map(({ id, kind }) => [id, kind]));
          if (refs.some(({ id, kind }) => kinds.get(id) !== kind)) return { count: 0, invalidMedia: true };
        }
        const result = await transaction.sitePage.updateMany({
          where: { key, version },
          data: { ...change, updatedBy: editor, version: { increment: 1 } },
        });
        if (result.count && action !== "save") {
          await transaction.sitePageMedia.deleteMany({ where: { pageKey: key } });
          if (ids.length && action === "publish") {
            await transaction.sitePageMedia.createMany({ data: ids.map((mediaId) => ({ pageKey: key, mediaId })) });
          }
        }
        return { count: result.count, invalidMedia: false };
      });
    },
  };
}
