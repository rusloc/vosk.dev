import "server-only";
import { createReader } from "@/lib/report-data/reader";
import { resolveArtifact, runArtifact } from "./artifacts";

// The site's one connection to the Office cost data: role `office_cost_reader`, which can read schema
// `office_cost_demo` (never a file's sender) and nothing else (data/office-cost/sql/002-roles.sql). The URL lives only
// in the server env (OFFICE_COST_DATABASE_URL, **Session pooler, port 5432**; a 6543 URL is refused). Pool, guards and
// reasons: src/lib/report-data/reader.ts.

/** One artifact, as a document: `months`, or `month/<YYYY-MM>` (lib/office-cost/schema.ts). */
export const readArtifact = createReader({
  envVar: "OFFICE_COST_DATABASE_URL",
  resolveArtifact,
  runArtifact,
  columns: false,
});
