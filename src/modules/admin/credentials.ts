import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const adminEmail = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const newAdminPassword = z.string().min(14).max(256);
export const adminLogin = z.strictObject({ email: adminEmail, password: z.string().min(1).max(256) });

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashAdminPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derivePassword(password, salt);
  return `scrypt-v1:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyAdminPassword(password: string, encoded: string | undefined): Promise<boolean> {
  const match = encoded?.match(/^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{128})$/);
  const candidate = await derivePassword(password, Buffer.from(match?.[1] ?? "0".repeat(32), "hex"));
  const expected = Buffer.from(match?.[2] ?? "0".repeat(128), "hex");
  return timingSafeEqual(candidate, expected) && Boolean(match);
}

export function digestSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionCsrfToken(token: string): string {
  return createHash("sha256").update("makeuplounge-admin-csrf:").update(token).digest("hex");
}

export function matchesCsrfToken(token: string, submitted: string | undefined): boolean {
  return Boolean(submitted && /^[0-9a-f]{64}$/.test(submitted) &&
    timingSafeEqual(Buffer.from(sessionCsrfToken(token), "hex"), Buffer.from(submitted, "hex")));
}
