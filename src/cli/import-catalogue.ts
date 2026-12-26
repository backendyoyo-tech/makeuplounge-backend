import { readFile } from "node:fs/promises";
import { z } from "zod";
import { createLogger } from "../common/logger.js";
import { loadEnvironment } from "../config/environment.js";
import { createDatabase } from "../database/client.js";
import { createCatalogueRepository } from "../modules/catalogue/repository.js";
import { catalogueEntrySchema } from "../modules/catalogue/schema.js";

const [file, ...extra] = process.argv.slice(2);
const connection = process.env.CATALOGUE_WRITE_DATABASE_URL?.trim() || process.env.ADMIN_DATABASE_URL?.trim();

try {
  if (!file || extra.length || !connection) {
    throw new Error("Supply one catalogue JSON file and configure a catalogue editor or admin database login.");
  }
  const input: unknown = JSON.parse(await readFile(file, "utf8"));
  const batch = z.array(catalogueEntrySchema).min(1).max(500).safeParse(input);
  if (!batch.success || new Set(batch.data.map((entry) => entry.slug)).size !== batch.data.length) {
    throw new Error("Catalogue entries did not pass validation or contain duplicate slugs.");
  }
  const config = loadEnvironment({ DATABASE_URL: connection, DB_POOL_MAX: "1", DB_TIMEOUT_MS: process.env.DB_TIMEOUT_MS });
  const database = createDatabase(config, createLogger("silent"));
  try {
    const inserted = await createCatalogueRepository(database.client).importNew(batch.data);
    console.log(`Imported ${inserted.count} new services; retained ${batch.data.length - inserted.count} existing services.`);
  } finally {
    await database.disconnect();
  }
} catch (error) {
  const code = error instanceof Error && "code" in error && typeof error.code === "string" && /^[A-Z0-9_]{4,30}$/.test(error.code)
    ? " (" + error.code + ")" : "";
  console.error("Catalogue import failed" + code + ". Check the JSON catalogue and configured editor connection.");
  process.exitCode = 1;
}
