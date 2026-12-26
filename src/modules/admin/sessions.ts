import { randomBytes } from "node:crypto";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { digestSessionToken, verifyAdminPassword } from "./credentials.js";

export const sessionDurationMs = 8 * 60 * 60 * 1000;

export function createAdminSessions(client: Pick<PrismaClient, "adminAccount" | "adminSession">) {
  return {
    async login(email: string, password: string): Promise<{ email: string; token: string } | null> {
      const account = await client.adminAccount.findUnique({
        where: { email },
        select: { email: true, active: true, passwordHash: true, credentialVersion: true },
      });
      if (!await verifyAdminPassword(password, account?.passwordHash) || !account?.active) {
        return null;
      }
      const token = randomBytes(32).toString("base64url");
      const now = new Date();
      await client.adminSession.deleteMany({ where: { expiresAt: { lte: now } } });
      await client.adminSession.create({
        data: {
          tokenDigest: digestSessionToken(token),
          accountEmail: account.email,
          credentialVersion: account.credentialVersion,
          expiresAt: new Date(now.getTime() + sessionDurationMs),
        },
        select: { tokenDigest: true },
      });
      return { email: account.email, token };
    },

    async lookup(token: string): Promise<string | null> {
      const session = await client.adminSession.findUnique({
        where: { tokenDigest: digestSessionToken(token), expiresAt: { gt: new Date() } },
        select: {
          credentialVersion: true,
          account: { select: { email: true, active: true, credentialVersion: true } },
        },
      });
      if (!session?.account.active || session.credentialVersion !== session.account.credentialVersion) {
        return null;
      }
      return session.account.email;
    },

    async revoke(token: string): Promise<void> {
      await client.adminSession.deleteMany({ where: { tokenDigest: digestSessionToken(token) } });
    },
  };
}
