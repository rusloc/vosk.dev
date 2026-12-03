import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkCompany } from "./checks";
import { COUNT_FIRST_ROW, masterWorkbook, revisionWorkbook } from "./excel";
import {
  LATE_OFFICE,
  LOADED_MONTHS,
  MISCODE,
  MONTHS,
  OPEN_MONTH,
  REJECTIONS,
  SEED,
  STEADY,
  SUPERSEDED,
  generate,
  isLate,
  registry,
  totals,
  type Company,
  type RegistryRow,
} from "./generate";
import { readZip } from "./zip";

let c: Company;
let reg: RegistryRow[];
beforeAll(() => {
  c = generate(SEED);
  reg = registry(c);
});

const sumTotals = (co: Company) => {
  const t = totals(co, registry(co), () => "all").get("all")!;
  return t;
};

describe("determinism", () => {
  it("the same seed gives the same totals and rows", () => {
    const again = generate(SEED);
    expect(sumTotals(again)).toEqual(sumTotals(c));
    expect(again.crm.slice(0, 50)).toEqual(c.crm.slice(0, 50));
    expect(again.submissions).toEqual(c.submissions);
  });
  it("another seed gives other figures", () => {
    expect(sumTotals(generate(SEED + 1)).book_qty).not.toBe(
      sumTotals(c).book_qty,
    );
  });
});

describe("invariants", () => {
  it("checkCompany finds nothing", () => {
    expect(checkCompany(c)).toEqual([]);
  });
  it("row counts", () => {
    expect(c.offices).toHaveLength(12);
    expect(c.products).toHaveLength(1000);
    expect(MONTHS).toHaveLength(24);
    expect(MONTHS[0]).toBe("2024-12-01");
    expect(OPEN_MONTH).toBe("2026-11-01");
    const perMonth = new Set(
      MONTHS.map((m) => c.crm.filter((r) => r.month === m).length),
    );
    expect(perMonth.size).toBe(1); // every office keeps its SKU list all 24 months
    expect(c.crm.length).toBe([...perMonth][0]! * 24);
    // 12 x 23 accepted + one rejected file per rejection story + one superseded file
    expect(c.submissions).toHaveLength(12 * 23 + REJECTIONS.length + 1);
    expect(c.submissions.some((s) => s.month === OPEN_MONTH)).toBe(false);
    expect(c.revisionLines.every((l) => LOADED_MONTHS.includes(l.month))).toBe(
      true,
    );
  });
  it("book stock rolls and is never negative", () => {
    const bad: string[] = [];
    const last = new Map<string, number>();
    for (const r of c.crm) {
      const k = `${r.office_id}|${r.sku}|${r.month}`;
      if (r.book_qty < 0) bad.push(`${k}: negative book`);
      const book =
        r.opening_qty +
        r.received_qty -
        r.sold_qty +
        r.transfer_in_qty -
        r.transfer_out_qty -
        r.written_off_qty;
      if (book !== r.book_qty) bad.push(`${k}: identity`);
      const prev = last.get(`${r.office_id}|${r.sku}`);
      if (prev !== undefined && prev !== r.opening_qty) bad.push(`${k}: roll`);
      last.set(`${r.office_id}|${r.sku}`, r.book_qty);
    }
    expect(bad).toEqual([]);
  });
  it("money is integer cents", () => {
    expect(
      c.products.every(
        (p) => Number.isInteger(p.unit_cost_cents) && p.unit_cost_cents > 0,
      ),
    ).toBe(true);
    expect(
      reg.every(
        (r) =>
          r.diff_value_cents === null || Number.isInteger(r.diff_value_cents),
      ),
    ).toBe(true);
  });
});

describe("registry diff math", () => {
  it("diff = counted − book, value = diff × unit cost, status from the sign", () => {
    const bad = reg.filter((r) => {
      if (r.status === "not_counted")
        return [
          r.counted_qty,
          r.damaged_qty,
          r.diff_qty,
          r.diff_value_cents,
        ].some((v) => v !== null);
      const diff = r.counted_qty! - r.book_qty;
      const status =
        r.status === "not_in_crm"
          ? r.book_qty === 0
            ? "not_in_crm"
            : "?"
          : diff === 0
            ? "match"
            : diff < 0
              ? "shortage"
              : "surplus";
      return (
        r.diff_qty !== diff ||
        r.diff_value_cents !== diff * r.unit_cost_cents ||
        r.status !== status
      );
    });
    expect(bad).toEqual([]);
  });
  it("totals add up: diff = shortage + surplus + not_in_crm", () => {
    const t = totals(c, reg, () => "all").get("all")!;
    const nic = reg
      .filter((r) => r.status === "not_in_crm")
      .reduce((s, r) => s + r.diff_value_cents!, 0);
    expect(t.diff_value_cents).toBe(
      t.shortage_value_cents + t.surplus_value_cents + nic,
    );
    expect(t.registry_lines).toBe(reg.length);
  });
});

describe("injected stories", () => {
  const lines = (o: string, m: string) =>
    reg.filter((r) => r.office_id === o && r.month === m);
  it("~2 % of lines show shrinkage, plus surpluses and damaged goods", () => {
    const counted = c.counts.filter((x) => x.month !== OPEN_MONTH);
    const share =
      counted.filter((x) => x.story === "shrinkage").length / counted.length;
    expect(share).toBeGreaterThan(0.012);
    expect(share).toBeLessThan(0.03);
    expect(reg.filter((r) => r.status === "surplus").length).toBeGreaterThan(
      100,
    );
    expect(
      c.revisionLines.filter((l) => l.damaged_qty > 0).length,
    ).toBeGreaterThan(100);
  });
  it(`${STEADY.office_id} loses ${STEADY.category} every month from ${STEADY.from}`, () => {
    const rate = (m: string) => {
      const ls = lines(STEADY.office_id, m).filter(
        (r) => r.category === STEADY.category,
      );
      return ls.filter((r) => r.status === "shortage").length / ls.length;
    };
    for (const m of LOADED_MONTHS) {
      if (m < STEADY.from) expect(rate(m)).toBeLessThan(0.1);
      else expect(rate(m)).toBeGreaterThan(0.3);
    }
  });
  it(`one SKU counted under the wrong code (${MISCODE.office_id}, ${MISCODE.month})`, () => {
    const ls = lines(MISCODE.office_id, MISCODE.month);
    const missing = ls.filter((r) => r.status === "not_counted");
    const extra = ls.filter((r) => r.status === "not_in_crm");
    expect(missing).toHaveLength(1);
    expect(extra).toHaveLength(1);
    expect(extra[0]!.counted_qty).toBe(missing[0]!.book_qty);
    expect(
      reg.filter(
        (r) => r.status === "not_counted" || r.status === "not_in_crm",
      ),
    ).toHaveLength(2);
  });
  it(`${LATE_OFFICE} is late every few months, nobody else is`, () => {
    const late = c.submissions.filter(
      (s) => s.status === "accepted" && isLate(s),
    );
    expect(late.length).toBeGreaterThanOrEqual(6);
    expect(new Set(late.map((s) => s.office_id))).toEqual(
      new Set([LATE_OFFICE]),
    );
    expect(c.offices.find((o) => o.office_id === LATE_OFFICE)!.sends_late).toBe(
      true,
    );
  });
  it("rejected files name a sheet, a cell and a problem, and are followed by an accepted file", () => {
    const rejected = c.submissions.filter((s) => s.status === "rejected");
    expect(rejected).toHaveLength(REJECTIONS.length);
    for (const s of rejected) {
      expect(s.errors.length).toBeGreaterThan(0);
      for (const e of s.errors)
        expect(e.sheet && e.cell && e.problem).toBeTruthy();
      const ok = c.submissions.find(
        (x) =>
          x.office_id === s.office_id &&
          x.month === s.month &&
          x.status === "accepted",
      )!;
      expect(ok.received_at.getTime()).toBeGreaterThan(s.received_at.getTime());
    }
    const problems = rejected.map((s) => s.errors[0]!.problem).join(" | ");
    expect(problems).toMatch(/not the sender's office/);
    expect(problems).toMatch(/not a whole number/);
    expect(problems).toMatch(/is missing/);
    expect(problems).toMatch(/already accepted/);
  });
  it("one accepted file is superseded by a corrected one", () => {
    const files = c.submissions.filter(
      (s) =>
        s.office_id === SUPERSEDED.office_id && s.month === SUPERSEDED.month,
    );
    expect(files.map((s) => s.status)).toEqual(["superseded", "accepted"]);
  });
});

describe("Excel files", () => {
  it("the office revision: table Count, layout v1, locked book, validated counts", async () => {
    const office = c.offices[2]!;
    const buf = await revisionWorkbook({
      office,
      month: OPEN_MONTH,
      lines: [
        {
          sku: "SKU-00001",
          product_name: "Stapler, small",
          unit: "pcs",
          book_qty: 5,
        },
      ],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Revision")!;
    expect(ws.getCell("H1").value).toBe("v1");
    expect(ws.getCell("B2").value).toBe(office.office_id);
    expect(ws.getCell(`D${COUNT_FIRST_ROW}`).value).toBe(5);
    expect(ws.getCell(`E${COUNT_FIRST_ROW}`).protection?.locked).toBe(false);
    expect(ws.getCell(`E${COUNT_FIRST_ROW}`).dataValidation?.type).toBe(
      "whole",
    );
    expect(wb.getWorksheet("Instructions")).toBeTruthy();
    const xml = readZip(buf)
      .find((e) => e.name === "xl/worksheets/sheet1.xml")!
      .data.toString();
    expect(xml).toContain('<sheetProtection sheet="1"');
    expect(readZip(buf).some((e) => e.name.startsWith("xl/tables/"))).toBe(
      true,
    );
  });
  it("the master carries a PivotTable over Registry that refreshes on load", async () => {
    const m = "2026-10-01";
    const buf = await masterWorkbook({
      month: m,
      officeCount: 12,
      registry: reg.filter((r) => r.month === m && r.office_id <= "OF02"),
      submissions: c.submissions.filter((s) => s.month === m),
    });
    const parts = new Map(
      readZip(buf).map((e) => [e.name, e.data.toString("utf8")]),
    );
    const cache = parts.get("xl/pivotCache/pivotCacheDefinition1.xml")!;
    expect(cache).toContain('refreshOnLoad="1"');
    expect(cache).toContain('<worksheetSource name="Registry"/>');
    const pt = parts.get("xl/pivotTables/pivotTable1.xml")!;
    expect(pt).toMatch(
      /axis="axisRow"[\s\S]*axis="axisCol"[\s\S]*axis="axisPage"/,
    );
    expect(pt).toContain('name="Sum of diff_value"');
    expect(parts.get("xl/workbook.xml")).toContain('<pivotCache cacheId="1"');
    expect(parts.get("[Content_Types].xml")).toContain("pivotTable+xml");
    expect(
      [...parts.keys()].some((k) =>
        /xl\/worksheets\/_rels\/sheet2\.xml\.rels/.test(k),
      ),
    ).toBe(true);
  });
});
