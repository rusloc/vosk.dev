/** Formatting for the Supplier Inbox replay. Pure, and free of `Date` so the server and the browser agree. */

export const money = (n: number) =>
  n.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const count = (n: number) => n.toLocaleString("en-GB");

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** "2026-11-20" or an ISO timestamp → "20 Nov 2026", read as written (no time zone shift). */
export function day(iso: string, year = true): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}${year ? ` ${y}` : ""}`;
}

/** 1202 → "1.2 s", 44812 → "44.8 s", 584140 → "9 min 44 s". */
export function duration(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** A call costs fractions of a cent: four decimals under ten cents, two above. */
export const usd = (n: number) => `$${n.toFixed(n < 0.1 ? 4 : 2)}`;

export const percent = (n: number) => `${Math.round(n * 100)}%`;

const MONEY_KEYS = new Set(["subtotal", "tax", "total"]);
const DATE_KEYS = new Set([
  "date",
  "due_date",
  "valid_until",
  "effective",
  "renewal_date",
]);

export function fieldValue(
  key: string,
  v: string | number | boolean | null,
): string {
  if (v === null) return "None";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return MONEY_KEYS.has(key) ? money(v) : String(v);
  return DATE_KEYS.has(key) && /^\d{4}-\d{2}-\d{2}/.test(v) ? day(v) : v;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
