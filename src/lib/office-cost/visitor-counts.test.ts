import { describe, expect, it, vi } from "vitest";
import { visitorCountsSchema } from "./schema";
import { clip } from "./shape";
import {
  MAX_COMMENT,
  MAX_VISITOR_BYTES,
  MAX_VISITOR_ROWS,
  VISITOR_COLUMNS,
  parseCsv,
  parseVisitorCsv,
  visitorSummary,
} from "./visitor-counts";
import { readVisitorCounts, visitorSheetUrl } from "./visitor-sheet";

const NOW = Date.parse("2026-12-03T12:00:00Z");
const HEADER = VISITOR_COLUMNS.join(",");
const SHEET_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd";

/** One CSV line of the sheet; every cell quoted, as Google writes it. */
const line = (
  cells: Partial<Record<(typeof VISITOR_COLUMNS)[number], string>>,
) =>
  VISITOR_COLUMNS.map((name) => {
    const defaults: Record<(typeof VISITOR_COLUMNS)[number], string> = {
      received_at: "2026-12-03T11:00:00Z",
      submission_id: "s-1",
      office_code: "OF03",
      month: "2026-11",
      sku: "SKU-00001",
      product: "Copy paper A4",
      book_qty: "50",
      counted_qty: "48",
      damaged_qty: "0",
      diff_qty: "-2",
      diff_cost: "-9.50",
      verdict: "short",
      comment: "",
      sender: "a***@example.com",
    };
    return `"${(cells[name] ?? defaults[name]).replaceAll('"', '""')}"`;
  }).join(",");

const csv = (...lines: string[]) => [HEADER, ...lines].join("\n");
/** Built from code points: no invisible character in this file. */
const ch = (...codes: number[]) => String.fromCharCode(...codes);

describe("CSV rows", () => {
  it("reads quoted fields, doubled quotes, line breaks inside quotes, CRLF and blank lines", () => {
    expect(parseCsv('a,"b,1","say ""hi"""\r\n\r\n"two\nlines",,x\n')).toEqual([
      ["a", "b,1", 'say "hi"'],
      ["two\nlines", "", "x"],
    ]);
    expect(parseCsv("")).toEqual([]);
    // an unclosed quote runs to the end and does not throw
    expect(parseCsv('a,"b\nc')).toEqual([["a", "b\nc"]]);
  });
});

describe("the visitor counts sheet", () => {
  it("turns good rows into the route's document, newest first, without the sender", () => {
    const doc = parseVisitorCsv(
      csv(
        line({
          received_at: "2026-12-03T09:00:00Z",
          verdict: "match",
          diff_qty: "0",
          diff_cost: "0",
        }),
        line({
          received_at: "2026-12-03T11:30:00Z",
          office_code: "OF12",
          verdict: "over",
          diff_qty: "3",
          diff_cost: "$1,250.5",
          counted_qty: "1,253",
          book_qty: "1250",
        }),
        line({
          received_at: "2026-12-03T10:00:00+00:00",
          verdict: "unknown_sku",
          sku: "XYZ-1",
          product: "",
          book_qty: "",
          diff_qty: "",
          diff_cost: "",
        }),
        line({
          received_at: "2026-12-03T08:00:00.123Z",
          verdict: "not_stocked",
          book_qty: "",
          diff_qty: "",
          diff_cost: "",
        }),
      ),
      NOW,
    );
    expect(visitorCountsSchema.safeParse(doc).success).toBe(true);
    expect(doc.ok).toBe(true);
    expect(doc.truncated).toBe(false);
    expect(doc.rows.map((r) => [r.receivedAt, r.verdict])).toEqual([
      ["2026-12-03T11:30:00Z", "over"],
      ["2026-12-03T10:00:00Z", "unknown_sku"],
      ["2026-12-03T09:00:00Z", "match"],
      ["2026-12-03T08:00:00Z", "not_stocked"],
    ]);
    expect(doc.rows[0]).toEqual({
      receivedAt: "2026-12-03T11:30:00Z",
      officeCode: "OF12",
      month: "2026-11",
      sku: "SKU-00001",
      product: "Copy paper A4",
      bookQty: 1250,
      countedQty: 1253,
      damagedQty: 0,
      diffQty: 3,
      diffCents: 125050,
      verdict: "over",
      comment: "",
    });
    expect(doc.rows[1]).toMatchObject({
      product: "",
      bookQty: null,
      diffQty: null,
      diffCents: null,
    });
    expect(JSON.stringify(doc)).not.toContain("example.com");
  });

  it("drops a row with any cell outside the contract, and keeps the rest", () => {
    const bad = [
      line({ received_at: "12/3/2026 11:00:00" }),
      line({ received_at: "2026-12-03T11:00:00+03:00" }),
      line({ received_at: "2026-13-45T11:00:00Z" }),
      line({ office_code: "OF13" }),
      line({ office_code: "of03" }),
      line({ office_code: "<b>OF03</b>" }),
      line({ month: "2026-13" }),
      line({ month: "Nov 2026" }),
      line({ sku: "" }),
      line({ sku: ch(0x202e) }),
      line({ book_qty: "12 pcs" }),
      line({ counted_qty: "1.5" }),
      line({ damaged_qty: "1e9" }),
      line({ diff_qty: "12345678901" }),
      line({ diff_cost: "=1+1" }),
      line({ diff_cost: "9.999" }),
      line({ verdict: "SHORT" }),
      line({ verdict: "accepted" }),
      // a row cut short
      '"2026-12-03T11:00:00Z","s-9","OF03"',
    ];
    const doc = parseVisitorCsv(csv(...bad, line({ comment: "kept" })), NOW);
    expect(doc.ok).toBe(true);
    expect(doc.rows.map((r) => r.comment)).toEqual(["kept"]);
  });

  it("drops rows older than 24 hours, and rows stamped in the future", () => {
    const doc = parseVisitorCsv(
      csv(
        line({ received_at: "2026-12-02T12:00:00Z", comment: "exactly 24 h" }),
        line({ received_at: "2026-12-02T11:59:59Z", comment: "too old" }),
        line({ received_at: "2026-11-01T11:00:00Z", comment: "a month old" }),
        line({ received_at: "2026-12-03T12:05:00Z", comment: "clock skew" }),
        line({ received_at: "2027-01-01T00:00:00Z", comment: "future" }),
      ),
      NOW,
    );
    expect(doc.rows.map((r) => r.comment)).toEqual([
      "clock skew",
      "exactly 24 h",
    ]);
  });

  it("reads at most 1,000 rows, the newest (the sheet's last), and says so", () => {
    const stamp = (i: number) =>
      new Date(NOW - (MAX_VISITOR_ROWS + 1 - i) * 1000).toISOString();
    const lines = Array.from({ length: MAX_VISITOR_ROWS + 1 }, (_, i) =>
      line({ received_at: stamp(i), comment: `row ${i}` }),
    );
    const doc = parseVisitorCsv(csv(...lines), NOW);
    expect(doc.rows).toHaveLength(MAX_VISITOR_ROWS);
    expect(doc.truncated).toBe(true);
    expect(doc.rows[0]?.comment).toBe(`row ${MAX_VISITOR_ROWS}`);
    expect(doc.rows.at(-1)?.comment).toBe("row 1");
    // exactly 1,000 is not truncated
    expect(parseVisitorCsv(csv(...lines.slice(1)), NOW).truncated).toBe(false);
  });

  it("strips control and direction characters and cuts long text", () => {
    const rlo = ch(0x202e);
    const doc = parseVisitorCsv(
      csv(
        line({
          comment: `ok${rlo}gpj.exe${ch(0x200b, 0x2066, 0xfeff, 0x07)}\ttab\nline${ch(0x9b, 0x61c)}`,
          product: `Paper${ch(0x202d)} A4${ch(0)}`,
          sku: ` SKU${ch(0x200f)}-7 `,
        }),
        line({
          comment: "x".repeat(900),
          product: "p".repeat(500),
          sku: "s".repeat(90),
        }),
      ),
      NOW,
    );
    const [first, second] = doc.rows;
    expect(first?.comment).toBe("okgpj.exetabline");
    expect(first?.product).toBe("Paper A4");
    expect(first?.sku).toBe("SKU-7");
    expect(second?.comment).toHaveLength(MAX_COMMENT);
    expect(second?.comment.endsWith("…")).toBe(true);
    expect(second?.product).toHaveLength(120);
    expect(second?.sku).toHaveLength(40);
    // the same cleaning as a file's name and errors (security review, finding 5)
    expect(clip(`a${rlo}b${ch(0x1b)}c`, 80)).toBe("abc");
  });

  it("keeps a formula-looking or markup-looking comment as the plain text it is", () => {
    const comments = [
      '=HYPERLINK("https://evil.example","click")',
      "+1+cmd|' /C calc'!A0",
      "@SUM(1,2)",
      "-2+3",
      '<img src=x onerror="alert(1)">',
      "<script>alert(1)</script>",
    ];
    const doc = parseVisitorCsv(
      csv(...comments.map((comment) => line({ comment }))),
      NOW,
    );
    expect(doc.rows.map((r) => r.comment)).toEqual(comments);
    expect(doc.rows.every((r) => typeof r.comment === "string")).toBe(true);
  });

  it("refuses a sheet whose columns are not the agreed ones", () => {
    const off = { ok: false, rows: [], truncated: false };
    // a column missing, columns in another order, another tab (Google answers with the first tab), nothing at all
    const missing = VISITOR_COLUMNS.filter((c) => c !== "verdict").join(",");
    expect(parseVisitorCsv(`${missing}\n${line({})}`, NOW)).toEqual(off);
    const swapped = [
      "office_code",
      ...VISITOR_COLUMNS.filter((c) => c !== "office_code"),
    ].join(",");
    expect(parseVisitorCsv(`${swapped}\n${line({})}`, NOW)).toEqual(off);
    expect(
      parseVisitorCsv('"Student Name","Gender"\n"Alexandra","Female"', NOW),
    ).toEqual(off);
    expect(parseVisitorCsv("", NOW)).toEqual(off);
    // a header in other case, with a BOM and Google's empty trailing columns, is the agreed one
    const loose = `${ch(0xfeff)}${VISITOR_COLUMNS.map((c) => `"${c.toUpperCase()} "`).join(",")},"",""`;
    expect(
      parseVisitorCsv(`${loose}\n${line({})},"",""`, NOW).rows,
    ).toHaveLength(1);
  });

  it("reads an HTML page as no table", () => {
    const html =
      '<!DOCTYPE html><html lang="en"><head><title>Sign in</title></head><body>received_at,submission_id</body></html>';
    expect(parseVisitorCsv(html, NOW)).toEqual({
      ok: false,
      rows: [],
      truncated: false,
    });
  });
});

describe("the summary the tab shows", () => {
  it("counts rows, shorts and overs and sums the diff cost, in all and by office", () => {
    const { rows } = parseVisitorCsv(
      csv(
        line({ office_code: "OF07", verdict: "short", diff_cost: "-10" }),
        line({ office_code: "OF03", verdict: "short", diff_cost: "-9.50" }),
        line({ office_code: "OF03", verdict: "over", diff_cost: "4.25" }),
        line({ office_code: "OF03", verdict: "match", diff_cost: "0" }),
        line({ office_code: "OF03", verdict: "bad_row", diff_cost: "" }),
      ),
      NOW,
    );
    expect(visitorSummary(rows)).toEqual({
      rows: 5,
      short: 2,
      over: 1,
      diffCents: -1525,
      offices: [
        { officeCode: "OF03", rows: 4, short: 1, over: 1, diffCents: -525 },
        { officeCode: "OF07", rows: 1, short: 1, over: 0, diffCents: -1000 },
      ],
    });
    expect(visitorSummary([])).toEqual({
      rows: 0,
      short: 0,
      over: 0,
      diffCents: 0,
      offices: [],
    });
  });
});

describe("the server's read of the sheet", () => {
  const respond = (
    body: string,
    type = "text/csv; charset=utf-8",
    status = 200,
  ) =>
    vi.fn<typeof fetch>(
      async () =>
        new Response(body, { status, headers: { "content-type": type } }),
    );
  const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});
  const OFF = { ok: false, rows: [], truncated: false };

  it("is off (null) without a sheet id, and asks nobody", async () => {
    const fetchImpl = respond(csv(line({})));
    expect(
      await readVisitorCounts({ sheetId: undefined, fetchImpl, now: NOW }),
    ).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("asks Google for the Counts tab as CSV, with no credential, a timeout and no redirects", async () => {
    const fetchImpl = respond(csv(line({})));
    const doc = await readVisitorCounts({
      sheetId: SHEET_ID,
      fetchImpl,
      now: NOW,
    });
    expect(doc?.rows).toHaveLength(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=Counts`,
    );
    expect(url).toBe(visitorSheetUrl(SHEET_ID));
    expect(init).toMatchObject({ redirect: "error", next: { revalidate: 60 } });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toBeUndefined();
  });

  it("reads an HTML page, an error status, a thrown fetch or a timeout as no rows, never as a failure", async () => {
    const error = quiet();
    const html = "<!DOCTYPE html><html><body>Sign in</body></html>";
    expect(
      await readVisitorCounts({
        sheetId: SHEET_ID,
        fetchImpl: respond(html, "text/html; charset=utf-8"),
        now: NOW,
      }),
    ).toEqual(OFF);
    // even an HTML page that says it is CSV
    expect(
      await readVisitorCounts({
        sheetId: SHEET_ID,
        fetchImpl: respond(html),
        now: NOW,
      }),
    ).toEqual(OFF);
    expect(
      await readVisitorCounts({
        sheetId: SHEET_ID,
        fetchImpl: respond(csv(line({})), "text/csv", 404),
        now: NOW,
      }),
    ).toEqual(OFF);
    const down = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(
      await readVisitorCounts({ sheetId: SHEET_ID, fetchImpl: down, now: NOW }),
    ).toEqual(OFF);
    const timeout = vi.fn<typeof fetch>(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(
      await readVisitorCounts({
        sheetId: SHEET_ID,
        fetchImpl: timeout,
        now: NOW,
      }),
    ).toEqual(OFF);
    expect(error).toHaveBeenCalledTimes(5);
    error.mockRestore();
  });

  it("stops reading at 1 MB and says the sheet held more", async () => {
    const one = line({ comment: "c".repeat(280) });
    const many = Array.from(
      { length: Math.ceil((MAX_VISITOR_BYTES * 1.5) / one.length) },
      () => one,
    );
    const doc = await readVisitorCounts({
      sheetId: SHEET_ID,
      fetchImpl: respond(csv(...many)),
      now: NOW,
    });
    expect(doc?.ok).toBe(true);
    expect(doc?.truncated).toBe(true);
    expect(doc?.rows.length).toBeLessThanOrEqual(MAX_VISITOR_ROWS);
    expect(doc?.rows.length).toBeGreaterThan(900);
  });
});
