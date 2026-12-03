import {
  VISITOR_VERDICTS,
  monthParam,
  officeCode,
  type VisitorCountsDoc,
  type VisitorRow,
  type VisitorVerdict,
} from "./schema";
import { clip } from "./shape";

/**
 * The visitor counts sheet, read as CSV and turned into the rows the report shows. Pure and framework-free: the server
 * parses (visitor-sheet.ts fetches the text), the UI sums (`visitorSummary`).
 *
 * Everything in the sheet is untrusted: the flow writes it from visitors' emails, and the sheet itself is only as
 * closed as its sharing settings. So a row is kept only when every cell fits the contract, text is cleaned of control
 * and direction characters and cut, and nothing is ever read as markup or as a formula: a comment that starts with "="
 * is the text "=…".
 */

/** The `Counts` tab's columns, in this order (the contract with the n8n flow). */
export const VISITOR_COLUMNS = [
  "received_at",
  "submission_id",
  "office_code",
  "month",
  "sku",
  "product",
  "book_qty",
  "counted_qty",
  "damaged_qty",
  "diff_qty",
  "diff_cost",
  "verdict",
  "comment",
  "sender",
] as const;

export const MAX_VISITOR_ROWS = 1000;
export const MAX_VISITOR_BYTES = 1024 * 1024;
export const VISITOR_TTL_MS = 24 * 60 * 60 * 1000;
/** A row stamped later than this past "now" is not a clock difference: it would never age out, so it is dropped. */
const MAX_AHEAD_MS = 10 * 60 * 1000;

export const MAX_SKU = 40;
export const MAX_PRODUCT = 120;
export const MAX_COMMENT = 300;

/**
 * RFC 4180 rows of a CSV text: quoted fields, `""` for a quote, line breaks inside quotes, CRLF or LF. Never throws:
 * an unclosed quote runs to the end of the text and that last row fails its checks later.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  // whether the current row has any character yet: a blank line is no row
  let started = false;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = "";
    started = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      started = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      started = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      if (started || field !== "") endRow();
    } else field += ch;
  }
  if (started || field !== "") endRow();
  return rows;
}

const ISO_UTC =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|\+00:00)$/;
const INTEGER = /^-?\d{1,9}$/;
const GROUPED_INTEGER = /^-?\d{1,3}(?:,\d{3}){1,2}$/;
const MONEY = /^-?\d{1,9}(?:\.\d{1,2})?$/;
const isVerdict = (text: string): text is VisitorVerdict =>
  (VISITOR_VERDICTS as readonly string[]).includes(text);

/** A whole number as the sheet shows it ("1250", "1,250", "-3"); empty is null (unknown); anything else is invalid. */
function quantity(cell: string): number | null | undefined {
  const text = cell.trim();
  if (text === "") return null;
  if (INTEGER.test(text)) return Number(text);
  if (GROUPED_INTEGER.test(text)) return Number(text.replaceAll(",", ""));
  return undefined;
}

/** `diff_cost` is an amount in dollars, with or without the sign and thousands commas, kept as integer cents like the rest of the report. */
function dollarsToCents(cell: string): number | null | undefined {
  const text = cell.trim().replace("$", "");
  if (text === "") return null;
  const plain = GROUPED_INTEGER.test(text.split(".")[0] ?? "")
    ? text.replaceAll(",", "")
    : text;
  return MONEY.test(plain) ? Math.round(Number(plain) * 100) : undefined;
}

/** One data row of the sheet as the report's row, or null when any cell breaks the contract or the row is too old. */
function visitorRow(cells: readonly string[], now: number): VisitorRow | null {
  if (cells.length < VISITOR_COLUMNS.length) return null;
  const [
    receivedAt = "",
    ,
    office = "",
    month = "",
    sku = "",
    product = "",
    book = "",
    counted = "",
    damaged = "",
    diff = "",
    diffCost = "",
    verdict = "",
    comment = "",
  ] = cells.map((c) => c.trim());

  if (!ISO_UTC.test(receivedAt)) return null;
  const at = Date.parse(receivedAt);
  if (Number.isNaN(at) || now - at > VISITOR_TTL_MS || at - now > MAX_AHEAD_MS)
    return null;
  if (!officeCode.safeParse(office).success) return null;
  if (!monthParam.safeParse(month).success) return null;
  if (!isVerdict(verdict)) return null;

  const cleanSku = clip(sku, MAX_SKU).trim();
  if (cleanSku === "") return null;
  const bookQty = quantity(book);
  const countedQty = quantity(counted);
  const damagedQty = quantity(damaged);
  const diffQty = quantity(diff);
  const diffCents = dollarsToCents(diffCost);
  if (
    bookQty === undefined ||
    countedQty === undefined ||
    damagedQty === undefined ||
    diffQty === undefined ||
    diffCents === undefined
  )
    return null;

  return {
    receivedAt: `${new Date(at).toISOString().slice(0, 19)}Z`,
    officeCode: office,
    month,
    sku: cleanSku,
    product: clip(product, MAX_PRODUCT),
    bookQty,
    countedQty,
    damagedQty,
    diffQty,
    diffCents,
    verdict,
    comment: clip(comment, MAX_COMMENT),
  };
}

/**
 * The sheet's CSV as the route's document; `now` is epoch milliseconds. `ok: false` when the text is not the agreed
 * table at all (an HTML page, another tab's columns: Google answers with the first tab when the named one is missing).
 * At most MAX_VISITOR_ROWS rows are checked, the newest: the flow appends, so they are the last ones.
 */
export function parseVisitorCsv(text: string, now: number): VisitorCountsDoc {
  const table = parseCsv(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  const header = table[0]?.map((h) => h.trim().toLowerCase());
  if (!header || VISITOR_COLUMNS.some((name, i) => header[i] !== name))
    return { ok: false, rows: [], truncated: false };

  const data = table.slice(1);
  const rows = data
    .slice(-MAX_VISITOR_ROWS)
    .flatMap((cells) => visitorRow(cells, now) ?? [])
    // newest first; a tie keeps the sheet's order (Array.prototype.sort is stable)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  return { ok: true, rows, truncated: data.length > MAX_VISITOR_ROWS };
}

// ---------------------------------------------------------------- what the UI draws

export type VisitorTally = {
  rows: number;
  short: number;
  over: number;
  /** Sum of the rows' diff cost, signed; a row without one adds nothing. */
  diffCents: number;
};

export type VisitorSummary = VisitorTally & {
  /** Only the offices that have rows, by code. */
  offices: (VisitorTally & { officeCode: string })[];
};

export function visitorSummary(rows: readonly VisitorRow[]): VisitorSummary {
  const total: VisitorTally = { rows: 0, short: 0, over: 0, diffCents: 0 };
  const byOffice = new Map<string, VisitorTally>();
  for (const row of rows) {
    const office = byOffice.get(row.officeCode) ?? {
      rows: 0,
      short: 0,
      over: 0,
      diffCents: 0,
    };
    byOffice.set(row.officeCode, office);
    for (const tally of [total, office]) {
      tally.rows++;
      if (row.verdict === "short") tally.short++;
      if (row.verdict === "over") tally.over++;
      tally.diffCents += row.diffCents ?? 0;
    }
  }
  return {
    ...total,
    offices: [...byOffice]
      .map(([officeCode, tally]) => ({ officeCode, ...tally }))
      .sort((a, b) => a.officeCode.localeCompare(b.officeCode)),
  };
}
