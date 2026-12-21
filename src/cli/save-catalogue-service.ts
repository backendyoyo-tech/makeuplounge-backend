import { readFile } from "node:fs/promises";
import { createLogger } from "../common/logger.js";
import { loadEnvironment } from "../config/environment.js";
import { createDatabase } from "../database/client.js";
import { createCatalogueRepository } from "../modules/catalogue/repository.js";
import { catalogueEntrySchema } from "../modules/catalogue/schema.js";

async function main(): Promise<void> {
  const [file, ...remaining] = process.argv.slice(2);
  if (!file || remaining.length) {
    console.error("Usage: npm run catalogue:save -- <service.json>");
    process.exitCode = 1;
    return;
  }

  if (!process.env.CATALOGUE_WRITE_DATABASE_URL?.trim()) {
    console.error("Set CATALOGUE_WRITE_DATABASE_URL to the authorized catalogue editor connection.");
    process.exitCode = 1;
    return;
  }

  let input: unknown;
  try {
    input = JSON.parse(await readFile(file, "utf8"));
  } catch {
    console.error("Could not read a valid JSON document from the supplied file.");
    process.exitCode = 1;
    return;
  }
  const entry = catalogueEntrySchema.safeParse(input);
  if (!entry.success) {
    const fields = [...new Set(entry.error.issues.map((issue) => issue.path.join(".") || "document"))];
    console.error("Invalid catalogue fields", fields.join(", "));
    process.exitCode = 1;
    return;
  }

  const config = loadEnvironment({ DATABASE_URL: process.env.CATALOGUE_WRITE_DATABASE_URL, DB_POOL_MAX: "1" });
  const database = createDatabase(config, createLogger("silent"));
  try {
    const saved = await createCatalogueRepository(database.client).save(entry.data);
    console.log(JSON.stringify(saved));
  } finally {
    await database.disconnect();
  }
}

try {
  await main();
} catch {
  console.error("Catalogue save failed. Verify the editor database connection and permissions.");
  process.exitCode = 1;
}
