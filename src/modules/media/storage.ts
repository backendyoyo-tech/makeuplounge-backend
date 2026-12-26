import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request } from "express";

export const mediaFormats = {
  photo: ["image/jpeg", "image/png", "image/webp"],
  reel: ["video/mp4", "video/webm"],
} as const;
export type MediaKind = keyof typeof mediaFormats;
type Mime = typeof mediaFormats[MediaKind][number];

export const uploadLimits = { photo: 10 * 1024 * 1024, reel: 80 * 1024 * 1024 } as const;
export const mediaPathPattern = /^\/media\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

function signatureMatches(mime: Mime, header: Buffer): boolean {
  switch (mime) {
    case "image/jpeg": return header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png": return header.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    case "image/webp": return header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
    case "video/mp4": return header.toString("ascii", 4, 8) === "ftyp";
    case "video/webm": return header.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex")) && header.includes("webm");
  }
}

export class UploadError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function createMediaStorage(directory: string) {
  const root = resolve(directory);
  return {
    root,
    async store(request: Request, kind: MediaKind) {
      const contentType = request.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
      const encoding = request.get("Content-Encoding");
      const allowed: readonly string[] = mediaFormats[kind];
      if (!contentType || !allowed.includes(contentType) || (encoding && encoding !== "identity")) {
        throw new UploadError(415, "unsupported_upload_type", "Upload a supported photo or reel without request compression.");
      }
      const length = request.get("Content-Length");
      if (!length || !/^[0-9]+$/.test(length)) {
        throw new UploadError(411, "upload_length_required", "Upload a file with a known size.");
      }
      const expected = Number(length);
      if (!expected) throw new UploadError(422, "empty_upload", "Choose a file to upload.");
      if (expected > uploadLimits[kind]) throw new UploadError(413, "upload_too_large", "Photos are limited to 10 MB and reels to 80 MB.");

      await mkdir(root, { recursive: true });
      const id = randomUUID();
      const pending = join(root, id + ".partial");
      const final = join(root, id);
      let bytes = 0;
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          bytes += chunk.length;
          if (bytes > expected) callback(new UploadError(413, "upload_too_large", "The file exceeded its declared size."));
          else callback(null, chunk);
        },
      });
      try {
        await pipeline(request, meter, createWriteStream(pending, { flags: "wx", mode: 0o600 }));
        const file = await open(pending, "r");
        try {
          const { buffer, bytesRead } = await file.read(Buffer.alloc(256), 0, 256, 0);
          if (bytes !== expected || !signatureMatches(contentType as Mime, buffer.subarray(0, bytesRead))) {
            throw new UploadError(422, "invalid_media_file", "The file does not match its selected media format.");
          }
        } finally {
          await file.close();
        }
        await rename(pending, final);
        return { id, kind, bytes, mimeType: contentType };
      } catch (error) {
        await rm(pending, { force: true });
        throw error;
      }
    },
    remove(id: string) {
      return rm(join(root, id), { force: true });
    },
  };
}
