import { createLogger } from "../common/logger.js";
import { loadEnvironment } from "../config/environment.js";
import { createDatabase } from "../database/client.js";
import { adminEmail, hashAdminPassword, newAdminPassword } from "../modules/admin/credentials.js";

async function main(): Promise<void> {
  const email = adminEmail.safeParse(process.env.ADMIN_BOOTSTRAP_EMAIL);
  const password = newAdminPassword.safeParse(process.env.ADMIN_BOOTSTRAP_PASSWORD);
  if (!email.success || !password.success || !process.env.MIGRATION_DATABASE_URL?.trim()) {
    console.error("Provide MIGRATION_DATABASE_URL, ADMIN_BOOTSTRAP_EMAIL, and a 14–256 character ADMIN_BOOTSTRAP_PASSWORD.");
    process.exitCode = 1;
    return;
  }
  const config = loadEnvironment({ DATABASE_URL: process.env.MIGRATION_DATABASE_URL, DB_POOL_MAX: "1" });
  const database = createDatabase(config, createLogger("silent"));
  try {
    const passwordHash = await hashAdminPassword(password.data);
    await database.client.adminAccount.upsert({
      where: { email: email.data },
      create: { email: email.data, passwordHash },
      update: { passwordHash, active: true, credentialVersion: { increment: 1 } },
      select: { email: true },
    });
    console.log("Administrator provisioned. Previous sessions for the account are invalid.");
  } finally {
    await database.disconnect();
  }
}

try {
  await main();
} catch {
  console.error("Administrator provisioning failed. Verify migration credentials and schema.");
  process.exitCode = 1;
}
