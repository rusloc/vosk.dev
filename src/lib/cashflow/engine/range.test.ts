import { beforeAll, describe, expect, it } from "vitest";
import { SECTIONS } from "../data/manifest";
import { loadTestDataset } from "../test-utils/dataset";
import { idx, period, priorPeriod, rangeMonths, rangePeriod } from "./calendar";
import type { Dataset } from "./data";
import { ledgerRows, lineTotals, sectionFlows } from "./direct";
import { fmtRange } from "./format";
import { metrics } from "./metrics";
import { selfCheck } from "./self-check";
import { statement } from "./statement";
import {
  parseUrlState,
  rangeSelection,
  selectionPeriod,
  serializeUrlState,
} from "./url-state";
import { kpiCards, recView, shellView, statementView } from "./view";

// Custom ranges (owner, 12-01): any contiguous run of months, picked by month or by quarter. A range's numbers are the
// sums of its months; opening cash is its first month's, closing cash its last month's.

let ds: Dataset;
beforeAll(async () => {
  ds = await loadTestDataset();
});

const RANGES: [string, number, number][] = [
  ["Oct 2025 – Oct 2026", 21, 33],
  ["Q3 2025 – Q1 2026", 18, 26],
  ["the whole data", 0, 33],
  ["two months across a year end", 11, 12],
];

describe("range = sum of its months", () => {
  it.each(RANGES)("%s", (_, a, b) => {
    const st = statement(ds, a, b);
    const months = Array.from({ length: b - a + 1 }, (_, k) =>
      statement(ds, a + k, a + k),
    );
    const sum = (f: (s: ReturnType<typeof statement>) => number) =>
      months.reduce((t, s) => t + f(s), 0);
    expect(st.ni).toBe(sum((s) => s.ni));
    expect(st.op).toBe(sum((s) => s.op));
    expect(st.iv).toBe(sum((s) => s.iv));
    expect(st.fn).toBe(sum((s) => s.fn));
    expect(st.net).toBe(sum((s) => s.net));
    // every statement account
    for (const acc of ds.accounts) {
      const v = [...st.dep, ...st.wc, ...st.inv, ...st.fin].find(
        (x) => x.id === acc.id,
      );
      const m = months.reduce(
        (t, s) =>
          t +
          ([...s.dep, ...s.wc, ...s.inv, ...s.fin].find((x) => x.id === acc.id)
            ?.val ?? 0),
        0,
      );
      expect(v?.val ?? 0).toBe(m);
    }
    // direct lines and activities
    const lt = lineTotals(ds, a, b);
    ds.lines.forEach((l) => {
      let net = 0;
      let n = 0;
      for (let i = a; i <= b; i++) {
        net += lineTotals(ds, i, i)[l.i]!.net;
        n += lineTotals(ds, i, i)[l.i]!.n;
      }
      expect([lt[l.i]!.net, lt[l.i]!.n]).toEqual([net, n]);
    });
    const fl = sectionFlows(ds, a, b);
    for (const k of SECTIONS) {
      let s = 0;
      for (let i = a; i <= b; i++) s += sectionFlows(ds, i, i)[k].net;
      expect(fl[k].net).toBe(s);
    }
    // the ledger behind it
    const p = rangePeriod(ds, a, b, "M");
    let rows = 0;
    for (let i = a; i <= b; i++)
      rows += ledgerRows(ds, {
        sec: "OP",
        line: null,
        d0: ds.mStart[i]!,
        d1: ds.mEnd[i]!,
      }).length;
    expect(
      ledgerRows(ds, { sec: "OP", line: null, d0: p.d0, d1: p.d1 }),
    ).toHaveLength(rows);
    // revenue, through the metrics
    let rev = 0;
    for (let i = a; i <= b; i++) rev += metrics(ds, { a: i, b: i }).revenue;
    expect(metrics(ds, p).revenue).toBe(rev);
  });
});

describe("range opening and closing cash tie to the month table", () => {
  it.each(RANGES)("%s", (_, a, b) => {
    const st = statement(ds, a, b);
    expect(st.open).toBe(ds.series.cashOpen[a]);
    expect(st.close).toBe(ds.series.cashClose[b]);
    expect(st.open + st.op + st.iv + st.fn).toBe(st.close);
    const p = rangePeriod(ds, a, b, "M");
    expect(metrics(ds, p).close).toBe(ds.series.cashClose[b]);
  });
});

describe("range period model", () => {
  it("by month and by quarter: months, labels, prior, partial", () => {
    const r = rangeMonths(ds, [2025, 10], [2026, 10], "M")!;
    expect(r).toEqual({ a: idx(ds, 2025, 10), b: idx(ds, 2026, 10) });
    const p = rangePeriod(ds, r.a, r.b, "M");
    expect([p.label, p.priorLabel, p.prior, p.key, p.partial]).toEqual([
      "Oct 2025 – Oct 2026",
      "Sep 2024 – Sep 2025",
      { a: idx(ds, 2024, 9), b: idx(ds, 2025, 9) },
      null,
      false,
    ]);
    expect(fmtRange(ds, p.d0, p.d1)).toBe("1 Oct 2025 – 31 Oct 2026");

    const q = rangeMonths(ds, [2025, 7], [2026, 1], "Q")!;
    expect(q).toEqual({ a: idx(ds, 2025, 7), b: idx(ds, 2026, 3) });
    const pq = rangePeriod(ds, q.a, q.b, "Q");
    expect([pq.label, pq.priorLabel, pq.days, pq.partial]).toEqual([
      "Q3 2025 – Q1 2026",
      "Q4 2024 – Q2 2025",
      274,
      false,
    ]);
    // a quarter range clipped at the data's end: partial, prior labelled by month
    const qe = rangeMonths(ds, [2026, 7], [2026, 12], "Q")!;
    expect(qe).toEqual({ a: idx(ds, 2026, 7), b: ds.months.length - 1 });
    const pe = rangePeriod(ds, qe.a, qe.b, "Q");
    expect([pe.label, pe.priorLabel, pe.partial]).toEqual([
      "Q3 2026 – Q4 2026",
      "Mar 2026 – Jun 2026",
      true,
    ]);
  });

  it("validates and clamps: start after end, outside the data, single month", () => {
    expect(rangeMonths(ds, [2026, 10], [2025, 10], "M")).toBeNull();
    expect(rangeMonths(ds, [2023, 1], [2024, 3], "M")).toEqual({ a: 0, b: 2 });
    expect(rangeMonths(ds, [2027, 1], [2027, 3], "M")).toBeNull();
    const one = rangePeriod(ds, 5, 5, "M");
    expect([one.label, one.key]).toEqual(["Jun 2024", "M-2024-06"]);
  });

  it("the prior is the run of equal length right before; none before the data", () => {
    expect(rangePeriod(ds, 0, 5, "M").prior).toBeNull();
    expect(rangePeriod(ds, 6, 11, "M").prior).toEqual({ a: 0, b: 5 });
    const p = rangePeriod(ds, 21, 33, "M");
    const pr = priorPeriod(ds, p)!;
    expect([pr.a, pr.b]).toEqual([8, 20]);
    const cards = kpiCards(ds, p, "USD");
    expect(cards[0]!.delta).toMatchObject({ label: "vs Sep ’24–Sep ’25" });
    expect(kpiCards(ds, rangePeriod(ds, 0, 3, "M"), "USD")[0]!.delta).toEqual({
      text: "no prior period",
    });
  });

  it("a range that is a calendar year equals the year, control key and self-check included", () => {
    const y = period(ds, "A", 2025, 12);
    const r = rangePeriod(ds, y.a, y.b, "M");
    expect(r.key).toBe("Y-2025");
    expect(metrics(ds, r)).toEqual(metrics(ds, y));
    expect(metrics(ds, priorPeriod(ds, r)!)).toEqual(
      metrics(ds, priorPeriod(ds, y)!),
    );
    expect(selfCheck(ds, r.key!).rows.every((x) => x.ok)).toBe(true);
    expect(recView(ds, r).count).toBe("44 / 44 tie ✓");
    // a range of no control key: Reconciliation explains, does not guess
    expect(recView(ds, rangePeriod(ds, 21, 33, "M")).count).toBeNull();
    // the last data year, Jan … Oct 2026
    expect(rangePeriod(ds, idx(ds, 2026, 1), 33, "M").key).toBe("Y-2026");
  });

  it("view models print the range", () => {
    const p = rangePeriod(ds, 18, 26, "Q");
    expect(shellView(ds, p, "USDk").trigger).toBe("Q3 2025 – Q1 2026");
    expect(shellView(ds, p, "USD").context).toMatch(
      /^Sline Advisory Services LLC · 1 Jul 2025 – 31 Mar 2026 · USD · as of /,
    );
    const vm = statementView(ds, p, "USD", new Set(SECTIONS));
    expect(vm.periodLabel).toBe("Q3 2025 – Q1 2026");
  });
});

describe("statement bars (12-01): balances to scale", () => {
  it("a month: balances on their own scale, movements keep the axis, both from zero", () => {
    const p = period(ds, "M", 2026, 10);
    const vm = statementView(ds, p, "USD", new Set(SECTIONS));
    expect(vm.balanceAxis).toBe("400,000");
    expect(vm.balanceLegend).toBe("Balance, own scale 0–400,000");
    const bal = vm.rows.filter((r) => r.k === "bal");
    // 351,232.32 and 315,129.46 of 400K
    expect(bal.map((r) => r.bar!.ratio)).toEqual([
      35123232 / 40000000,
      31512946 / 40000000,
    ]);
    expect(bal.map((r) => r.bar!.label)).toEqual(["351,232", "315,129"]);
    expect(vm.ticks.at(-1)).toBe("50,000");
    expect(
      Math.max(
        ...vm.rows.filter((r) => r.k !== "bal").map((r) => r.bar?.ratio ?? 0),
      ),
    ).toBe(1);
  });

  it("a year: balances share the movements' axis", () => {
    const p = period(ds, "A", 2025, 12);
    const vm = statementView(ds, p, "USDk", new Set(SECTIONS));
    expect(vm.balanceAxis).toBeNull();
    expect(vm.balanceLegend).toBe("Balance");
    const max = 30000000; // niceMax(299,118.89) = 300,000
    expect(vm.ticks.at(-1)).toBe("300.0k");
    const close = vm.rows.find((r) => r.edge === "end")!;
    expect(close.bar!.ratio).toBe(29911889 / max);
  });
});

describe("URL: ranges, and old links keep working", () => {
  const round = (q: string) => serializeUrlState(ds, parseUrlState(ds, q));
  it("round trips by month and by quarter", () => {
    expect(round("p=r-2025-10-2026-10")).toBe("p=r-2025-10-2026-10");
    expect(round("p=rq-2025-3-2026-1&u=k")).toBe("p=rq-2025-3-2026-1&u=k");
    const s = parseUrlState(ds, "p=rq-2025-3-2026-1").sel;
    expect(selectionPeriod(ds, s).label).toBe("Q3 2025 – Q1 2026");
    expect(
      serializeUrlState(ds, {
        ...parseUrlState(ds, ""),
        sel: rangeSelection(ds, 21, 33, "M"),
      }),
    ).toBe("p=r-2025-10-2026-10");
  });
  it("clamps the end, refuses a bad start or a reversed range", () => {
    expect(round("p=r-2026-01-2026-12")).toBe("p=r-2026-01-2026-10");
    expect(round("p=rq-2026-3-2026-4")).toBe("p=rq-2026-3-2026-4");
    expect(round("p=r-2026-10-2025-10")).toBe("");
    expect(round("p=r-2023-01-2024-05")).toBe("");
    expect(round("p=r-2025-13-2026-01")).toBe("");
    expect(round("p=rq-2025-5-2026-1")).toBe("");
  });
  it("old links", () => {
    for (const q of ["p=m-2024-01", "p=q-2026-3", "p=y-2025", "p=ytd"])
      expect(round(q)).toBe(q);
  });
});
