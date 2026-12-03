import {
  GAP_STATUSES,
  type GapLine,
  type GapStatus,
  type MonthDoc,
  type OfficeMonth,
  type OfficeStatus,
  type RevisionFile,
} from "./schema";

/**
 * The Office cost report's data shaping, pure and framework-free: the server turns the reader's rows into a month's
 * document (`buildMonth`), the UI turns that document into what it draws (`monthTotals`, `filterLines`).
 */

// ---------------------------------------------------------------- rows, as queries.ts reads them

export type OfficeRow = {
  office_id: string;
  office_name: string;
  city: string;
};

export type FileRow = {
  submission_id: number;
  office_id: string | null;
  file_name: string;
  /** UTC, ISO 8601 */
  received_at: string;
  status: "accepted" | "rejected" | "superseded";
  errors: unknown;
  row_count: number;
};

/** The registry of one month, grouped: office × category × line status. */
export type GroupRow = {
  office_id: string;
  category: string;
  status: "match" | "shortage" | "surplus" | "not_counted" | "not_in_crm";
  n: number;
  /** Sum of diff_value_cents, signed (0 for match and not_counted). */
  diff_cents: number;
  damaged_qty: number;
  damaged_cents: number;
};

export type LineRow = {
  office_id: string;
  sku: string;
  product_name: string;
  category: string;
  unit: string;
  unit_cost_cents: number;
  book_qty: number;
  counted_qty: number;
  damaged_qty: number;
  diff_qty: number;
  diff_cents: number;
  status: GapStatus;
};

// ---------------------------------------------------------------- months

/** Every month from `first` to `last` ("YYYY-MM"), both included. */
export function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let y = Number(first.slice(0, 4));
  let m = Number(first.slice(5, 7));
  for (let ym = first; ym <= last; ym = `${y}-${String(m).padStart(2, "0")}`) {
    out.push(ym);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** The month the report opens on: the newest closed one (the open month starts empty), or the only one. */
export function defaultMonth(months: readonly string[], open: string): string {
  const closed = months.filter((m) => m < open);
  return closed.at(-1) ?? months.at(-1) ?? open;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "2026-10" → "Oct 2026". Sliced, never parsed: no Date, no time zone. */
export function monthLabel(month: string): string {
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`;
}

// ---------------------------------------------------------------- one office's status

/**
 * A file is late from day 6 of the following month, 00:00 UTC (docs/office-cost/README.md; the same rule as
 * `fn_month_status` in data/office-cost/sql/003-functions.sql, which the site's reader may not execute).
 */
export function deadlineOf(month: string): number {
  // Date.UTC's month is 0-based, so the month number itself is the following month; day 6 = five whole days later
  return Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 6);
}

/**
 * sent: an accepted file, and the office's first good file (accepted, or accepted then superseded) came in time;
 * late: a closed month only, an accepted file but the first good one came after the deadline (the open month has no
 * deadline yet: the demo's open month never closes); rejected: files came, none is accepted; missing: no file.
 * `files` are the office's files of the month: a stranger's file, or one for a month that was not open, is stored with
 * office_id and month null (data/office-cost/sql/005-fixes.sql) and never reaches here.
 */
export function officeStatus(
  files: readonly Pick<FileRow, "status" | "received_at">[],
  month: string,
  open: string,
): OfficeStatus {
  if (files.length === 0) return "missing";
  if (!files.some((f) => f.status === "accepted")) return "rejected";
  if (month === open) return "sent";
  const firstGood = Math.min(
    ...files
      .filter((f) => f.status !== "rejected")
      .map((f) => Date.parse(f.received_at)),
  );
  return firstGood < deadlineOf(month) ? "sent" : "late";
}

// ---------------------------------------------------------------- one month's document

/**
 * A file's name and the text inside its errors come from whoever emailed the file (the open month is a public
 * try-it), so they are shown as plain text only and clipped here, before they leave the server.
 */
export const MAX_FILE_NAME = 80;
export const MAX_ERROR_TEXT = 240;
export const MAX_FILE_ERRORS = 20;

/**
 * Control characters and the invisible direction marks (U+202E and its kin reorder what a reader sees), taken out of
 * any text a visitor chose before it is shown (security review 12-03, finding 5). Written as code points, so no
 * invisible character sits in this file: C0, DEL + C1, the Arabic letter mark, zero-width and direction marks,
 * embeddings and overrides, word joiner to the isolates, the BOM.
 */
const UNSAFE_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x61c, 0x61c],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2069],
  [0xfeff, 0xfeff],
];
const hex = (code: number) => String.raw`\u{` + code.toString(16) + "}";
const UNSAFE_CHARS = new RegExp(
  `[${UNSAFE_RANGES.map(([from, to]) => `${hex(from)}-${hex(to)}`).join("")}]`,
  "gu",
);

export const cleanText = (text: string) => text.replace(UNSAFE_CHARS, "");

/** A visitor's text, cleaned and cut to `max` characters. */
export function clip(text: string, max: number): string {
  const clean = cleanText(text);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** A stored `errors` value as the UI lists it; anything that is not a `{sheet, cell, problem}` entry is dropped. */
function fileErrors(raw: unknown): RevisionFile["errors"] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_FILE_ERRORS).flatMap((e: unknown) => {
    if (!e || typeof e !== "object") return [];
    const { sheet, cell, problem } = e as Record<string, unknown>;
    if (typeof problem !== "string") return [];
    return [
      {
        sheet: typeof sheet === "string" ? clip(sheet, 31) : null,
        cell: typeof cell === "string" ? clip(cell, 20) : null,
        problem: clip(problem, MAX_ERROR_TEXT),
      },
    ];
  });
}

const isGap = (status: GroupRow["status"]): status is GapStatus =>
  (GAP_STATUSES as readonly string[]).includes(status);

export function buildMonth(
  month: string,
  open: string,
  rows: {
    offices: readonly OfficeRow[];
    files: readonly FileRow[];
    groups: readonly GroupRow[];
    lines: readonly LineRow[];
  },
): MonthDoc {
  const offices = rows.offices.map((o): OfficeMonth => {
    const files = rows.files.filter((f) => f.office_id === o.office_id);
    const office: OfficeMonth = {
      id: o.office_id,
      name: o.office_name,
      city: o.city,
      status: officeStatus(files, month, open),
      files: files.length,
      lastReceivedAt:
        files
          .map((f) => f.received_at)
          .sort()
          .at(-1) ?? null,
      lines: { match: 0, shortage: 0, surplus: 0, notCounted: 0, notInCrm: 0 },
      shortageCents: 0,
      surplusCents: 0,
      notInCrmCents: 0,
      damagedQty: 0,
      damagedCents: 0,
    };
    for (const g of rows.groups) {
      if (g.office_id !== o.office_id) continue;
      office.damagedQty += g.damaged_qty;
      office.damagedCents += g.damaged_cents;
      switch (g.status) {
        case "match":
          office.lines.match += g.n;
          break;
        case "not_counted":
          office.lines.notCounted += g.n;
          break;
        case "shortage":
          office.lines.shortage += g.n;
          office.shortageCents -= g.diff_cents;
          break;
        case "surplus":
          office.lines.surplus += g.n;
          office.surplusCents += g.diff_cents;
          break;
        case "not_in_crm":
          office.lines.notInCrm += g.n;
          office.notInCrmCents += g.diff_cents;
          break;
      }
    }
    return office;
  });

  const byCategory = new Map<string, MonthDoc["categories"][number]>();
  let linesTotal = 0;
  for (const g of rows.groups) {
    if (!isGap(g.status)) continue;
    linesTotal += g.n;
    const c = byCategory.get(g.category) ?? {
      category: g.category,
      shortageCents: 0,
      surplusCents: 0,
      lines: 0,
    };
    c.lines += g.n;
    if (g.status === "shortage") c.shortageCents -= g.diff_cents;
    // counted stock the CRM does not list is a surplus of its category
    else c.surplusCents += g.diff_cents;
    byCategory.set(g.category, c);
  }

  return {
    month,
    open: month === open,
    offices,
    categories: [...byCategory.values()].sort(
      (a, b) =>
        b.shortageCents - a.shortageCents ||
        a.category.localeCompare(b.category),
    ),
    lines: rows.lines.map((l): GapLine => ({
      officeId: l.office_id,
      sku: l.sku,
      product: l.product_name,
      category: l.category,
      unit: l.unit,
      unitCostCents: l.unit_cost_cents,
      bookQty: l.book_qty,
      countedQty: l.counted_qty,
      damagedQty: l.damaged_qty,
      diffQty: l.diff_qty,
      diffCents: l.diff_cents,
      status: l.status,
    })),
    linesTotal,
    files: rows.files.map((f): RevisionFile => ({
      id: f.submission_id,
      officeId: f.office_id,
      fileName: clip(f.file_name, MAX_FILE_NAME),
      receivedAt: f.received_at,
      status: f.status,
      errors: fileErrors(f.errors),
      rowCount: f.row_count,
    })),
  };
}

// ---------------------------------------------------------------- what the UI draws

export type MonthTotals = {
  offices: Record<OfficeStatus, number>;
  shortageCents: number;
  /** Surpluses, with counted stock the CRM does not list. */
  surplusCents: number;
  /** surplus − shortage: what the count adds to (or takes off) the book. */
  netCents: number;
  damagedQty: number;
  damagedCents: number;
  /** Lines with a count (everything but `not_counted`). */
  counted: number;
  notCounted: number;
  /** Counted lines that equal the book, 0…1; null when nothing is counted. */
  matchRate: number | null;
};

export function monthTotals(doc: Pick<MonthDoc, "offices">): MonthTotals {
  const t: MonthTotals = {
    offices: { sent: 0, late: 0, rejected: 0, missing: 0 },
    shortageCents: 0,
    surplusCents: 0,
    netCents: 0,
    damagedQty: 0,
    damagedCents: 0,
    counted: 0,
    notCounted: 0,
    matchRate: null,
  };
  let match = 0;
  for (const o of doc.offices) {
    t.offices[o.status]++;
    t.shortageCents += o.shortageCents;
    t.surplusCents += o.surplusCents + o.notInCrmCents;
    t.damagedQty += o.damagedQty;
    t.damagedCents += o.damagedCents;
    t.counted +=
      o.lines.match + o.lines.shortage + o.lines.surplus + o.lines.notInCrm;
    t.notCounted += o.lines.notCounted;
    match += o.lines.match;
  }
  t.netCents = t.surplusCents - t.shortageCents;
  t.matchRate = t.counted > 0 ? match / t.counted : null;
  return t;
}

export type LineFilter = {
  /** An office code, or "all". */
  office: string;
  status: GapStatus | "all";
  category: string;
  /** Part of a SKU or a product name, any case. */
  query: string;
};

export const NO_FILTER: LineFilter = {
  office: "all",
  status: "all",
  category: "all",
  query: "",
};

/** The lines a filter keeps, in the document's order (largest value first). */
export function filterLines(
  lines: readonly GapLine[],
  f: LineFilter,
): GapLine[] {
  const q = f.query.trim().toLowerCase();
  return lines.filter(
    (l) =>
      (f.office === "all" || l.officeId === f.office) &&
      (f.status === "all" || l.status === f.status) &&
      (f.category === "all" || l.category === f.category) &&
      (q === "" ||
        l.sku.toLowerCase().includes(q) ||
        l.product.toLowerCase().includes(q)),
  );
}
