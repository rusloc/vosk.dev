import { afterEach, describe, expect, it, vi } from "vitest";

const readArtifact = vi.fn();
const readVisitorCounts = vi.fn();
vi.mock("@/lib/office-cost/server", () => ({ readArtifact }));
vi.mock("@/lib/office-cost/visitor-sheet", () => ({ readVisitorCounts }));

const { GET } = await import("./route");

const get = (path: string, query = "") =>
  GET(new Request(`https://site.example/api/office-cost/${path}${query}`), {
    params: Promise.resolve({ path: path.split("/") }),
  });

afterEach(() => {
  vi.clearAllMocks();
});

describe("the Office cost data route", () => {
  it("answers 404 to any query string, before it reads anything (security review, finding 6)", async () => {
    for (const [path, query] of [
      ["months", "?z=1"],
      ["month/2026-10", "?z=1"],
      ["month/2026-10", "?"],
      ["visitor-counts", "?sheet=Other"],
      ["months", "?a=1&b=2#x"],
    ] as const) {
      const res = await get(path, query);
      expect(res.status, `${path}${query}`).toBe(404);
      expect(res.headers.get("cache-control")).toBeNull();
    }
    expect(readArtifact).not.toHaveBeenCalled();
    expect(readVisitorCounts).not.toHaveBeenCalled();
  });

  it("still serves the database's artifacts, kept 30 seconds at the CDN", async () => {
    readArtifact.mockResolvedValue({ status: 200, body: { months: [] } });
    const res = await get("month/2026-10");
    expect(res.status).toBe(200);
    expect(readArtifact).toHaveBeenCalledWith("month/2026-10");
    expect(res.headers.get("cache-control")).toContain("s-maxage=30");
    expect(readVisitorCounts).not.toHaveBeenCalled();
  });

  it("serves the visitor counts without touching the database, kept 60 seconds at the CDN", async () => {
    const doc = { ok: true, rows: [], truncated: false };
    readVisitorCounts.mockResolvedValue(doc);
    const res = await get("visitor-counts");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(doc);
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=0, s-maxage=60, stale-while-revalidate=60",
    );
    expect(readArtifact).not.toHaveBeenCalled();
  });

  it("answers 404 for the visitor counts while no sheet id is set", async () => {
    readVisitorCounts.mockResolvedValue(null);
    expect((await get("visitor-counts")).status).toBe(404);
    expect(readArtifact).not.toHaveBeenCalled();
  });
});
