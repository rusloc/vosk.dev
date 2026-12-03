import "server-only";
import { env } from "@/lib/env";
import type { VisitorCountsDoc } from "./schema";
import { MAX_VISITOR_BYTES, parseVisitorCsv } from "./visitor-counts";

// The report's second source (owner, 12-03): a public Google Sheet the n8n flow fills with visitors' rows. Visitors'
// counts never reach the database, so nothing a visitor sends can write to it; the site only reads the sheet's `Counts`
// tab through Google's public CSV answer. No credential and no Google SDK: the sheet is shared "anyone with the link
// can view", and its id (OFFICE_COST_VISITOR_SHEET_ID, lib/env.ts) is not a secret. Unset, the feature is off.
//
// Why this URL form (checked 12-03 on a public sheet): `gviz/tq?tqx=out:csv` answers 200 `text/csv` directly, by tab
// NAME. `export?format=csv` needs the tab's numeric gid and redirects to another host. Two traps of gviz, both handled
// in the parser: a tab name that does not exist answers with the FIRST tab (so the header row is checked), and a
// column of mostly numbers drops its text cells (so an empty quantity is "unknown", not an error).

const SHEET_TAB = "Counts";
const TIMEOUT_MS = 4000;
/** Next's data cache keeps Google's answer this long, so a burst of readers is one request to Google. */
const REVALIDATE_S = 60;

const OFF: VisitorCountsDoc = { ok: false, rows: [], truncated: false };

export const visitorSheetUrl = (sheetId: string) =>
  `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&headers=1&sheet=${SHEET_TAB}`;

/** At most `max` bytes of a response body as text; the rest is not read (`cut`). */
async function readCapped(
  res: Response,
  max: number,
): Promise<{ text: string; cut: boolean }> {
  if (!res.body) return { text: "", cut: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value.subarray(0, max - size));
    size += value.byteLength;
  }
  const cut = size >= max;
  if (cut) await reader.cancel().catch(() => undefined);
  return { text: new TextDecoder().decode(Buffer.concat(chunks)), cut };
}

/**
 * The visitor counts of the last 24 hours, or null when the feature is off (no sheet id). Never throws: a sheet that
 * does not answer, answers something else than CSV, or is no longer shared reads as `ok: false` with no rows.
 * The arguments are the tests' seam; the route calls it bare.
 */
export async function readVisitorCounts({
  sheetId = env.OFFICE_COST_VISITOR_SHEET_ID,
  fetchImpl = fetch,
  now = Date.now(),
}: {
  sheetId?: string;
  fetchImpl?: typeof fetch;
  now?: number;
} = {}): Promise<VisitorCountsDoc | null> {
  if (!sheetId) return null;
  try {
    const res = await fetchImpl(visitorSheetUrl(sheetId), {
      // a sheet that stopped being public redirects to a sign-in page: not followed
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: REVALIDATE_S },
    });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.toLowerCase().startsWith("text/csv")) {
      console.error(
        `office-cost visitor sheet: HTTP ${res.status}, ${type || "no content type"}`,
      );
      await res.body?.cancel().catch(() => undefined);
      return OFF;
    }
    const { text, cut } = await readCapped(res, MAX_VISITOR_BYTES);
    const doc = parseVisitorCsv(text, now);
    if (!doc.ok)
      console.error("office-cost visitor sheet: not the agreed columns");
    return cut ? { ...doc, truncated: true } : doc;
  } catch (error) {
    // a timeout, a network error, a refused redirect; the message holds no secret (there is none)
    console.error(
      `office-cost visitor sheet: ${error instanceof Error ? error.message : String(error)}`,
    );
    return OFF;
  }
}
