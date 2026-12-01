import type { Dataset } from "./data";

// Periods (handoff 02 § 3.2, CF-ENG-02 … CF-ENG-05; mock `period()`). Months are indexed 0 … N−1 from the manifest;
// "last" = the last data month. Mode M month · Q quarter · A calendar year · Y year to date · R custom range (owner,
// 12-01: any contiguous run of months, picked by month or by quarter; compared with the run of equal length before it).

export const MON = [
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
] as const;

export type Mode = "M" | "Q" | "A" | "Y";
export type Quick = "YTD" | "QTD" | "MTD";
export const QUICK_MODE: Record<Quick, Mode> = { YTD: "Y", QTD: "Q", MTD: "M" };
/** The step a custom range was picked in: months or quarters. */
export type Grain = "M" | "Q";

export interface Period {
  mode: Mode | "R";
  y: number;
  m: number;
  /** first and last month index */
  a: number;
  b: number;
  label: string;
  /** control key (`M-2026-10`, `Y-2025`) or null */
  key: string | null;
  prior: { a: number; b: number } | null;
  priorLabel: string;
  /** the prior as a KPI tile prints it: priorLabel, or for a range `Sep ’24–Sep ’25` (the tile is narrow) */
  priorShort: string;
  /** first and last day index */
  d0: number;
  d1: number;
  days: number;
  partial: boolean;
}

/** [year, month 1–12] of month index i */
export function ym(ds: Dataset, i: number): [number, number] {
  const k = ds.months[0]!;
  const t = +k.slice(0, 4) * 12 + (+k.slice(5, 7) - 1) + i;
  return [Math.floor(t / 12), (t % 12) + 1];
}

/** month index of (y, m 1–12); may be outside 0 … N−1 */
export function idx(ds: Dataset, y: number, m: number): number {
  const k = ds.months[0]!;
  return y * 12 + (m - 1) - (+k.slice(0, 4) * 12 + (+k.slice(5, 7) - 1));
}

export const lastIx = (ds: Dataset) => ds.months.length - 1;

/** The period of (mode, y, m); `m` is the selected month (for Q any month of the quarter, for A the year's last data month). */
export function period(ds: Dataset, mode: Mode, y: number, m: number): Period {
  const N = ds.months.length;
  const e = idx(ds, y, m);
  let a = e;
  let b = e;
  let label: string;
  let key: string | null = null;
  if (mode === "Q") {
    const q = Math.ceil(m / 3);
    a = idx(ds, y, q * 3 - 2);
    b = Math.min(idx(ds, y, q * 3), N - 1);
    label = `Q${q} ${y}`;
  } else if (mode === "Y") {
    a = idx(ds, y, 1);
    label = `YTD ${MON[m - 1]} ${y}`;
    if (m === 12 || e === N - 1) key = `Y-${y}`;
  } else if (mode === "A") {
    a = idx(ds, y, 1);
    b = Math.min(idx(ds, y, 12), N - 1);
    label = String(y);
    key = `Y-${y}`;
  } else {
    label = `${MON[m - 1]} ${y}`;
    key = `M-${ds.months[e]}`;
  }
  const len = b - a + 1;
  const pa =
    mode === "Y" || mode === "A" ? a - 12 : mode === "Q" ? a - 3 : a - 1;
  const prior = pa >= 0 ? { a: pa, b: pa + len - 1 } : null;
  let priorLabel = "";
  if (prior) {
    const [py, pm] = ym(ds, pa);
    priorLabel =
      mode === "M"
        ? `${MON[pm - 1]} ${py}`
        : mode === "Q"
          ? `Q${Math.ceil(pm / 3)} ${py}`
          : mode === "A"
            ? len === 12
              ? String(y - 1)
              : `Jan–${MON[len - 1]} ${y - 1}`
            : `YTD ${py}`;
  }
  const d0 = ds.mStart[a]!;
  const d1 = ds.mEnd[b]!;
  return {
    mode,
    y,
    m,
    a,
    b,
    label,
    key,
    prior,
    priorLabel,
    priorShort: priorLabel,
    d0,
    d1,
    days: d1 - d0 + 1,
    partial: (mode === "Q" && b - a < 2) || (mode === "A" && b - a < 11),
  };
}

/**
 * The label of months a … b: `Oct 2025 – Oct 2026` (one month: `Oct 2025`), or by quarter `Q3 2025 – Q1 2026`;
 * `short`: `Oct ’25–Oct ’26`.
 */
export function rangeLabel(
  ds: Dataset,
  a: number,
  b: number,
  grain: Grain,
  short = false,
): string {
  const f = (i: number) => {
    const [y, m] = ym(ds, i);
    const yy = short ? `’${String(y % 100).padStart(2, "0")}` : String(y);
    return grain === "Q" ? `Q${Math.ceil(m / 3)} ${yy}` : `${MON[m - 1]} ${yy}`;
  };
  const x = f(a);
  const z = f(b);
  return x === z ? x : short ? `${x}–${z}` : `${x} – ${z}`;
}

/**
 * The months a custom range covers: by month, start … end month; by quarter, the first month of the start quarter …
 * the last month of the end quarter. Clamped to the data (0 … N−1); null when the start is after the end or the range
 * holds no data month.
 */
export function rangeMonths(
  ds: Dataset,
  from: [number, number],
  to: [number, number],
  grain: Grain,
): { a: number; b: number } | null {
  const N = ds.months.length;
  const qs = (m: number) =>
    grain === "Q" ? (Math.ceil(m / 3) - 1) * 3 + 1 : m;
  const qe = (m: number) => (grain === "Q" ? Math.ceil(m / 3) * 3 : m);
  const a0 = idx(ds, from[0], qs(from[1]));
  const b0 = idx(ds, to[0], qe(to[1]));
  if (a0 > b0) return null;
  const a = Math.max(0, a0);
  const b = Math.min(N - 1, b0);
  return a <= b ? { a, b } : null;
}

/**
 * A custom range of months a … b (0 ≤ a ≤ b ≤ N−1). Every number is a sum over its months, like any other period;
 * opening cash is the first month's, closing cash the last month's. The comparison is the run of equal length right
 * before it; none when that run would start before the data. Control key only when the range is exactly a month or a
 * calendar year (to the last data month), so Reconciliation stays on the control file.
 */
export function rangePeriod(
  ds: Dataset,
  a: number,
  b: number,
  grain: Grain,
): Period {
  const N = ds.months.length;
  const len = b - a + 1;
  const [ya, ma] = ym(ds, a);
  const [yb, mb] = ym(ds, b);
  let key: string | null = null;
  if (a === b) key = `M-${ds.months[a]}`;
  else if (ya === yb && ma === 1 && (mb === 12 || b === N - 1)) key = `Y-${ya}`;
  const pa = a - len;
  const prior = pa >= 0 ? { a: pa, b: a - 1 } : null;
  // a quarter-picked range clipped at the data's end has a partial last quarter: its prior is labelled by month
  const pg: Grain = grain === "Q" && len % 3 === 0 ? "Q" : "M";
  const d0 = ds.mStart[a]!;
  const d1 = ds.mEnd[b]!;
  return {
    mode: "R",
    y: yb,
    m: mb,
    a,
    b,
    label: rangeLabel(ds, a, b, grain),
    key,
    prior,
    priorLabel: prior ? rangeLabel(ds, prior.a, prior.b, pg) : "",
    priorShort: prior ? rangeLabel(ds, prior.a, prior.b, pg, true) : "",
    d0,
    d1,
    days: d1 - d0 + 1,
    partial: grain === "Q" && mb % 3 !== 0,
  };
}

/** The window of a period shifted to its prior (same mode and labels are not needed: metrics read a and b only). */
export function priorPeriod(ds: Dataset, p: Period): Period | null {
  if (!p.prior) return null;
  const { a, b } = p.prior;
  return {
    ...p,
    a,
    b,
    d0: ds.mStart[a]!,
    d1: ds.mEnd[b]!,
    days: ds.mEnd[b]! - ds.mStart[a]! + 1,
  };
}

/** Quick handles resolve against the last data month (CF-ENG-04). */
export function quickPeriod(ds: Dataset, q: Quick): Period {
  const [y, m] = ym(ds, lastIx(ds));
  return period(ds, QUICK_MODE[q], y, m);
}

/** The period a control key stands for (the self-check): `M-2026-10` → month; `Y-2025` → YTD to Dec or the last month. */
export function keyPeriod(ds: Dataset, key: string): Period {
  const y = +key.slice(2, 6);
  if (key[0] === "M") return period(ds, "M", y, +key.slice(7, 9));
  const [ly, lm] = ym(ds, lastIx(ds));
  return period(ds, "Y", y, y === ly ? lm : 12);
}

/** Does month (y, m) carry data? */
export const hasMonth = (ds: Dataset, y: number, m: number) => {
  const i = idx(ds, y, m);
  return i >= 0 && i <= lastIx(ds);
};

/** The data years, first to last. */
export function dataYears(ds: Dataset): number[] {
  const [y0] = ym(ds, 0);
  const [y1] = ym(ds, lastIx(ds));
  const out: number[] = [];
  for (let y = y0; y <= y1; y++) out.push(y);
  return out;
}
