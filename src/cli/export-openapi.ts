import { writeFileSync } from "node:fs";
import { openApiDocument } from "../common/openapi.js";

const output = new URL("../../docs/openapi.json", import.meta.url);
writeFileSync(output, JSON.stringify(openApiDocument, null, 2) + "\n");
