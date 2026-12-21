import { parseArgs } from "node:util";
import { z } from "zod";
import { createLogger } from "../common/logger.js";
import { loadEnvironment } from "../config/environment.js";
import { createDatabase } from "../database/client.js";
import { createEnquiryRepository } from "../modules/enquiries/repository.js";

const optionsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  after: z.uuid().optional(),
});

async function main(): Promise<void> {
  let args: ReturnType<typeof optionsSchema.parse>;
  try {
    const { values } = parseArgs({
      options: { limit: { type: "string" }, after: { type: "string" } },
    });
    args = optionsSchema.parse(values);
  } catch {
    console.error("Usage: npm run enquiries:list -- [--limit 1-100] [--after enquiry-uuid]");
    process.exitCode = 1;
    return;
  }

  if (!process.env.ENQUIRY_REVIEW_DATABASE_URL?.trim()) {
    console.error("Set ENQUIRY_REVIEW_DATABASE_URL to the authorized enquiry reviewer connection.");
    process.exitCode = 1;
    return;
  }

  const config = loadEnvironment({ DATABASE_URL: process.env.ENQUIRY_REVIEW_DATABASE_URL, DB_POOL_MAX: "1" });
  const database = createDatabase(config, createLogger("silent"));
  try {
    const rows = await createEnquiryRepository(database.client).list(args.limit + 1, args.after);
    const data = rows.slice(0, args.limit);
    const nextCursor = rows.length > args.limit ? data.at(-1)?.id : null;
    console.log(JSON.stringify({ data, nextCursor }, null, 2));
  } finally {
    await database.disconnect();
  }
}

try {
  await main();
} catch {
  console.error("Enquiry review failed. Verify the reviewer database connection and permissions.");
  process.exitCode = 1;
}
