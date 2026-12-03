import { NextResponse } from "next/server";
import { readArtifact } from "@/lib/office-cost/server";
import { clientIp, rateLimiter } from "@/lib/report-data/rate-limit";

// The Office cost report's data from Supabase (schema `office_cost_demo`): `months` and `month/<YYYY-MM>`.
// Not the shared handler (src/lib/report-data/route.ts): that one lets the CDN keep an answer for a day, right for a
// frozen snapshot. This data is live: a visitor emails a count to the demo inbox and then looks for it here. So the CDN
// keeps an answer for 30 seconds only, which still shields the database from a burst.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL =
  "public, max-age=0, s-maxage=30, stale-while-revalidate=60";

// A session reads `months` and one month, then a month per pick of the month list.
const isRateLimited = rateLimiter({ max: 120, windowMs: 10 * 60 * 1000 });

export async function GET(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  if (isRateLimited(clientIp(req))) {
    return new Response("Too many requests", { status: 429 });
  }

  const { path } = await ctx.params;
  const artifact = path.join("/");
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
