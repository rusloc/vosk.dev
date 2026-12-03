import type { Sql } from "postgres";
import { readMonth, readMonths } from "./queries";
import { monthParam } from "./schema";

// Artifact name → what the Office cost report reads (2026-12-03): `months`, and `month/<YYYY-MM>`. The name comes from
// the request path, so it is checked here before anything reaches SQL; any other name is a 404 at the route.

export type OfficeCostQuery = { kind: "document"; name: string };

const MONTH_PREFIX = "month/";

/** The query for one artifact name, or null when the report never reads that name. */
export function resolveArtifact(name: string): OfficeCostQuery | null {
  if (name === "months") return { kind: "document", name };
  if (!name.startsWith(MONTH_PREFIX)) return null;
  return monthParam.safeParse(name.slice(MONTH_PREFIX.length)).success
    ? { kind: "document", name }
    : null;
}

/** Runs a resolved query on the reader connection. A month outside the CRM's span throws: the route answers 502. */
export async function runArtifact(
  sql: Sql,
  q: OfficeCostQuery,
): Promise<unknown> {
  if (q.name === "months") return readMonths(sql);
  const month = q.name.slice(MONTH_PREFIX.length);
  const doc = await readMonth(sql, month);
  if (!doc) throw new Error(`${month}: not in the CRM's months`);
  return doc;
}
