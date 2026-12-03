import { NextResponse } from "next/server";
import { VISITOR_ARTIFACT } from "@/lib/office-cost/schema";
import { readArtifact } from "@/lib/office-cost/server";
import { readVisitorCounts } from "@/lib/office-cost/visitor-sheet";
import { clientIp, rateLimiter } from "@/lib/report-data/rate-limit";

// The Office cost report's data from Supabase (schema `office_cost_demo`): `months` and `month/<YYYY-MM>`.
// Not the shared handler (src/lib/report-data/route.ts): that one lets the CDN keep an answer for a day, right for a
// frozen snapshot. This data is live: a visitor emails a count to the demo inbox and then looks for it here. So the CDN
// keeps an answer for 30 seconds only, which still shields the database from a burst.
//
// `visitor-counts` (owner, 12-03) is the second source and never touches the database: visitors' rows from the public
// Google Sheet the n8n flow fills (lib/office-cost/visitor-sheet.ts), kept 60 seconds at the CDN; 404 while no sheet
// id is set.
//
// No `dynamic = "force-dynamic"`: a GET that reads the request is dynamic already, and that setting would switch off
// the 60-second data cache of the sheet read (`next.revalidate`).
export const runtime = "nodejs";

const CACHE_CONTROL =
  "public, max-age=0, s-maxage=30, stale-while-revalidate=60";
const VISITOR_CACHE_CONTROL =
  "public, max-age=0, s-maxage=60, stale-while-revalidate=60";

// A session reads `months` and one month, then a month per pick of the month list.
const isRateLimited = rateLimiter({ max: 120, windowMs: 10 * 60 * 1000 });

export async function GET(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  // No artifact takes a parameter. A query string would only make a new CDN cache key per request and so reach the
  // database every time (security review 12-03, finding 6); a bare "?" counts too.
  if (req.url.includes("?")) return new Response("Not found", { status: 404 });

  if (isRateLimited(clientIp(req))) {
    return new Response("Too many requests", { status: 429 });
  }

  const { path } = await ctx.params;
  const artifact = path.join("/");

  if (artifact === VISITOR_ARTIFACT) {
    // never throws; null: the feature is off
    const doc = await readVisitorCounts();
    if (!doc) return new Response("Not found", { status: 404 });
    return NextResponse.json(doc, {
      headers: { "Cache-Control": VISITOR_CACHE_CONTROL },
    });
  }
  try {
    const result = await readArtifact(artifact);
    if (result.status !== 200)
      return new Response(
        result.status === 404 ? "Not found" : "Report data is not configured",
        { status: result.status },
      );
    return NextResponse.json(result.body, {
      headers: { "Cache-Control": CACHE_CONTROL },
    });
  } catch (error) {
    // The message may name a host or a table, never a credential; the body stays generic.
    console.error(
      `office-cost artifact ${artifact}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return new Response("Report data unavailable", { status: 502 });
  }
}
