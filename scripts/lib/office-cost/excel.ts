import ExcelJS from "exceljs";
import {
  DEADLINE_DAYS,
  LAYOUT_VERSION,
  deadline,
  ym,
  type Office,
  type RegistryRow,
  type Submission,
} from "./generate";
import {
  addPivot,
  axisItems,
  bodySize,
  repack,
  type PivotField,
  type PivotSpec,
} from "./pivot";

// The two Excel layouts of docs/office-cost/README.md ("Excel layouts"), written with exceljs (a devDependency, build
// scripts only). Every file is re-packed with fixed zip timestamps and fixed document dates: same input, same bytes.

const DOC_DATE = new Date(Date.UTC(2026, 11, 1));
export const MONEY = '"$"#,##0.00;[Red]-"$"#,##0.00';
const INPUT_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFFF7D6" },
};
const BOLD: Partial<ExcelJS.Font> = { bold: true };

function book(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "vosk.dev";
  wb.lastModifiedBy = "vosk.dev";
  wb.created = DOC_DATE;
  wb.modified = DOC_DATE;
  return wb;
}
async function bytes(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------- Office revision (one per office per month) ----------

/** Rows of the Count table start here (row 7 is its header). */
export const COUNT_FIRST_ROW = 8;
export const COUNT_COLUMNS = [
  "SKU",
  "Product",
  "Unit",
  "Book qty",
  "Counted qty",
  "Damaged qty",
  "Comment",
] as const;

export interface RevisionLineIn {
  sku: string;
  product_name: string;
  unit: string;
  book_qty: number;
  counted?: number | string | null;
  damaged?: number | string | null;
  comment?: string | null;
}
export interface RevisionFile {
  office: Office;
  month: string;
  lines: RevisionLineIn[];
  /** What the header's office code cell says (default: the office's own code). */
  officeCode?: string;
  countedBy?: string;
  countDate?: Date;
}

const INSTRUCTIONS = [
  "1. Count every SKU on the Revision sheet in your warehouse on the last working day of the month.",
  '2. Type the units you found in "Counted qty" (whole numbers, 0 if none); damaged units count too, and also go in "Damaged qty".',
  '3. Leave a count blank only if you could not count that SKU, and say why in "Comment".',
  '4. Fill "Counted by" and "Count date" at the top. Do not change the office code, the month, the SKU or Book qty columns, and do not add, delete or rename columns.',
  `5. Save as .xlsx and email it to head office by day ${DEADLINE_DAYS} of the next month: the reply lists your discrepancies, or the cells to fix if the file is rejected.`,
];

export async function revisionWorkbook(f: RevisionFile): Promise<Buffer> {
  const wb = book();
  const ws = wb.addWorksheet("Revision", {
    views: [{ state: "frozen", ySplit: COUNT_FIRST_ROW - 1 }],
  });
  ws.columns = [
    { width: 13 },
    { width: 44 },
    { width: 8 },
    { width: 11 },
    { width: 13 },
    { width: 13 },
    { width: 40 },
    { width: 6, hidden: true },
  ];
  ws.getCell("A1").value = "Month-end stock revision";
  ws.getCell("A1").font = { bold: true, size: 14 };
  ws.getCell("H1").value = LAYOUT_VERSION; // hidden column H: the layout version the flow checks
  wb.definedNames.add("Revision!$H$1", "LayoutVersion");
  const header: [string, ExcelJS.CellValue, boolean][] = [
    ["Office code", f.officeCode ?? f.office.office_id, false],
    ["Month", ym(f.month), false],
    ["Counted by", f.countedBy ?? null, true],
    ["Count date", f.countDate ?? null, true],
  ];
  header.forEach(([label, value, input], i) => {
    const r = 2 + i;
    ws.getCell(`A${r}`).value = label;
    ws.getCell(`A${r}`).font = BOLD;
    const c = ws.getCell(`B${r}`);
    c.value = value;
    c.alignment = { horizontal: "left" };
    if (input) {
      c.fill = INPUT_FILL;
      c.protection = { locked: false };
    }
  });
  ws.getCell("C2").value = `${f.office.office_name}, ${f.office.city}`;
  ws.getCell("C2").font = { italic: true, color: { argb: "FF6B7280" } };
  ws.getCell("B5").numFmt = "yyyy-mm-dd";
  ws.getCell("B5").dataValidation = {
    type: "date",
    operator: "greaterThan",
    allowBlank: true,
    formulae: [new Date(Date.UTC(2020, 0, 1))],
    showErrorMessage: true,
    errorTitle: "Count date",
    error: "Type a date, e.g. 2026-11-30.",
  };

  ws.addTable({
    name: "Count",
    ref: `A${COUNT_FIRST_ROW - 1}`,
    headerRow: true,
    style: { theme: "TableStyleLight9", showRowStripes: true },
    columns: COUNT_COLUMNS.map((name) => ({ name, filterButton: true })),
    rows: f.lines.map((l) => [
      l.sku,
      l.product_name,
      l.unit,
      l.book_qty,
      l.counted ?? null,
      l.damaged ?? null,
      l.comment ?? null,
    ]),
  });
  const last = COUNT_FIRST_ROW + f.lines.length - 1;
  for (let r = COUNT_FIRST_ROW; r <= last; r++)
    for (const col of ["E", "F", "G"]) {
      const c = ws.getCell(`${col}${r}`);
      c.protection = { locked: false };
      c.fill = INPUT_FILL;
      if (col !== "G")
        c.dataValidation = {
          type: "whole",
          operator: "greaterThanOrEqual",
          allowBlank: true,
          formulae: [0],
          showErrorMessage: true,
          errorTitle: col === "E" ? "Counted qty" : "Damaged qty",
          error: "Type a whole number, 0 or more.",
        };
    }
  // locked: everything else (header block, SKU, Product, Unit, Book qty). No password: the lock guards the layout
  // against slips, not people; Review > Unprotect Sheet opens it.
  await ws.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatColumns: true,
    autoFilter: true,
    sort: false,
    insertRows: false,
    deleteRows: false,
    insertColumns: false,
    deleteColumns: false,
  });

  const help = wb.addWorksheet("Instructions");
  help.getColumn(1).width = 120;
  help.getCell("A1").value = "How to fill and send the revision";
  help.getCell("A1").font = { bold: true, size: 14 };
  INSTRUCTIONS.forEach((t, i) => {
    help.getCell(`A${3 + i}`).value = t;
    help.getCell(`A${3 + i}`).alignment = { wrapText: true, vertical: "top" };
  });
  return repack(await bytes(wb));
}

// ---------- Master (one per month, for head office) ----------

/** The Registry sheet's columns: the registry view's, with money in dollars (`unit_cost`, `diff_value`). */
export const REGISTRY_COLUMNS = [
  "month",
  "office_id",
  "office_name",
  "city",
  "sku",
  "product_name",
  "category",
  "unit",
  "unit_cost",
  "book_qty",
  "counted_qty",
  "damaged_qty",
  "diff_qty",
  "diff_value",
  "status",
] as const;
export const SUBMISSION_COLUMNS = [
  "submission_id",
  "office_id",
  "month",
  "file_name",
  "sender",
  "received_at",
  "layout_version",
  "status",
  "errors",
  "row_count",
] as const;

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const dollars = (c: number | null) => (c === null ? null : c / 100);
function registryCells(r: RegistryRow): (string | number | Date | null)[] {
  return [
    toDate(r.month),
    r.office_id,
    r.office_name,
    r.city,
    r.sku,
    r.product_name,
    r.category,
    r.unit,
    r.unit_cost_cents / 100,
    r.book_qty,
    r.counted_qty,
    r.damaged_qty,
    r.diff_qty,
    dollars(r.diff_value_cents),
    r.status,
  ];
}

export interface MasterFile {
  /** null: the reusable template (empty tables, the pivot, the formulas). */
  month: string | null;
  officeCount: number;
  registry: RegistryRow[];
  submissions: Submission[];
}

/** Top 50 exceptions by absolute value; a line left uncounted ranks by its book value (its value itself is unknown). */
export function exceptions(reg: RegistryRow[], n = 50): RegistryRow[] {
  const rank = (r: RegistryRow) =>
    Math.abs(r.diff_value_cents ?? r.book_qty * r.unit_cost_cents);
  return reg
    .filter((r) => r.status !== "match")
    .sort(
      (a, b) =>
        rank(b) - rank(a) ||
        a.office_id.localeCompare(b.office_id) ||
        a.sku.localeCompare(b.sku),
    )
    .slice(0, n);
}

function table(
  ws: ExcelJS.Worksheet,
  name: string,
  columns: readonly string[],
  rows: (string | number | Date | null)[][],
  formats: Record<string, string>,
) {
  ws.addTable({
    name,
    ref: "A1",
    headerRow: true,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: columns.map((c) => ({ name: c, filterButton: true })),
    rows: rows.length ? rows : [columns.map(() => null)], // an Excel Table needs one data row, even a blank one
  });
  const n = Math.max(1, rows.length);
  columns.forEach((c, i) => {
    const fmt = formats[c];
    if (!fmt) return;
    for (let r = 2; r <= n + 1; r++) ws.getCell(r, i + 1).numFmt = fmt;
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

export async function masterWorkbook(m: MasterFile): Promise<Buffer> {
  const wb = book();
  wb.calcProperties.fullCalcOnLoad = true;
  const summary = wb.addWorksheet("Summary");
  const pivot = wb.addWorksheet("Pivot");
  const regWs = wb.addWorksheet("Registry");
  const excWs = wb.addWorksheet("Exceptions");
  const subWs = wb.addWorksheet("Submissions");

  // Registry, Exceptions, Submissions: Excel Tables
  const money = { unit_cost: MONEY, diff_value: MONEY, month: "yyyy-mm" };
  const regRows = m.registry.map(registryCells);
  table(regWs, "Registry", REGISTRY_COLUMNS, regRows, money);
  table(
    excWs,
    "Exceptions",
    REGISTRY_COLUMNS,
    exceptions(m.registry).map(registryCells),
    money,
  );
  const subs = [...m.submissions].sort(
    (a, b) => a.received_at.getTime() - b.received_at.getTime(),
  );
  table(
    subWs,
    "Submissions",
    SUBMISSION_COLUMNS,
    subs.map((s) => [
      s.submission_id,
      s.office_id,
      toDate(s.month),
      s.file_name,
      s.sender,
      s.received_at,
      s.layout_version,
      s.status,
      s.errors.map((e) => `${e.sheet}!${e.cell}: ${e.problem}`).join("; ") ||
        null,
      s.row_count,
    ]),
    { month: "yyyy-mm", received_at: "yyyy-mm-dd hh:mm" },
  );
  for (const ws of [regWs, excWs])
    REGISTRY_COLUMNS.forEach(
      (c, i) =>
        (ws.getColumn(i + 1).width =
          c === "product_name"
            ? 36
            : c === "office_name" || c === "category"
              ? 20
              : 13),
    );
  SUBMISSION_COLUMNS.forEach(
    (c, i) =>
      (subWs.getColumn(i + 1).width =
        c === "errors"
          ? 70
          : c === "file_name"
            ? 44
            : c === "sender"
              ? 28
              : 16),
  );

  // Summary: formulas over the tables (the template fills itself once the flow writes the tables), cached results
  const reg = m.registry;
  const cents = (st: string) =>
    reg
      .filter((r) => r.status === st)
      .reduce((s, r) => s + (r.diff_value_cents ?? 0), 0);
  const count = (st: string) => reg.filter((r) => r.status === st).length;
  const accepted = subs.filter((s) => s.status === "accepted");
  const due = m.month ? deadline(m.month) : null;
  summary.getColumn(1).width = 30;
  summary.getColumn(2).width = 20;
  summary.getCell("A1").value = m.month
    ? `Office cost: master, ${ym(m.month)}`
    : "Office cost: master";
  summary.getCell("A1").font = { bold: true, size: 14 };
  type Line = [string, ExcelJS.CellValue, string?];
  const f = (formula: string, result: number): ExcelJS.CellValue => ({
    formula,
    result,
  });
  const lines: (Line | null)[] = [
    ["Month", m.month ? ym(m.month) : null],
    ["Late from (UTC)", due, "yyyy-mm-dd hh:mm"],
    ["Offices", m.officeCount],
    null,
    ["Files received", f("COUNTA(Submissions[file_name])", subs.length)],
    [
      "Offices accepted",
      f('COUNTIFS(Submissions[status],"accepted")', accepted.length),
    ],
    [
      "Offices late",
      f(
        'IF(B3="",0,COUNTIFS(Submissions[status],"accepted",Submissions[received_at],">="&B3))',
        due
          ? accepted.filter((s) => s.received_at.getTime() >= due.getTime())
              .length
          : 0,
      ),
    ],
    [
      "Files rejected",
      f(
        'COUNTIFS(Submissions[status],"rejected")',
        subs.filter((s) => s.status === "rejected").length,
      ),
    ],
    ["Offices missing", f("B4-B7", m.officeCount - accepted.length)],
    null,
    ["Lines", f("COUNTA(Registry[sku])", reg.length)],
    ["Match", f('COUNTIFS(Registry[status],"match")', count("match"))],
    [
      "Shortage lines",
      f('COUNTIFS(Registry[status],"shortage")', count("shortage")),
    ],
    [
      "Surplus lines",
      f('COUNTIFS(Registry[status],"surplus")', count("surplus")),
    ],
    [
      "Not counted",
      f('COUNTIFS(Registry[status],"not_counted")', count("not_counted")),
    ],
    [
      "Not in CRM",
      f('COUNTIFS(Registry[status],"not_in_crm")', count("not_in_crm")),
    ],
    [
      "Shortage value",
      f(
        'SUMIFS(Registry[diff_value],Registry[status],"shortage")',
        cents("shortage") / 100,
      ),
      MONEY,
    ],
    [
      "Surplus value",
      f(
        'SUMIFS(Registry[diff_value],Registry[status],"surplus")',
        cents("surplus") / 100,
      ),
      MONEY,
    ],
    [
      "Not in CRM value",
      f(
        'SUMIFS(Registry[diff_value],Registry[status],"not_in_crm")',
        cents("not_in_crm") / 100,
      ),
      MONEY,
    ],
    [
      "Net difference",
      f(
        "SUM(Registry[diff_value])",
        reg.reduce((s, r) => s + (r.diff_value_cents ?? 0), 0) / 100,
      ),
      MONEY,
    ],
  ];
  lines.forEach((l, i) => {
    if (!l) return;
    const r = 2 + i;
    summary.getCell(`A${r}`).value = l[0];
    summary.getCell(`A${r}`).font = BOLD;
    const c = summary.getCell(`B${r}`);
    c.value = l[1];
    c.alignment = { horizontal: "right" };
    if (l[2]) c.numFmt = l[2];
  });
  summary.getCell(`A${3 + lines.length}`).value =
    "Money in USD. Times in UTC. The Pivot sheet refreshes from Registry when the file opens.";
  summary.getCell(`A${3 + lines.length}`).font = {
    italic: true,
    color: { argb: "FF6B7280" },
  };

  // Pivot: the cells a refreshed PivotTable would show (rows office, columns category, filter status), so a viewer
  // that never refreshes still has the figures; the PivotTable itself is added to the zip below.
  const fields: PivotField[] = REGISTRY_COLUMNS.map((name, i) => ({
    name,
    kind:
      name === "month"
        ? "date"
        : ["unit_cost", "diff_value"].includes(name)
          ? "number"
          : ["book_qty", "counted_qty", "damaged_qty", "diff_qty"].includes(
                name,
              )
            ? "integer"
            : "string",
    values: regRows.length ? regRows.map((r) => r[i]!) : [null],
  }));
  const col = (n: string) =>
    REGISTRY_COLUMNS.indexOf(n as (typeof REGISTRY_COLUMNS)[number]);
  const spec: PivotSpec = {
    sheet: "Pivot",
    table: "Registry",
    name: "DiffByOffice",
    fields,
    rowField: col("office_id"),
    colField: col("category"),
    pageField: col("status"),
    dataField: col("diff_value"),
    dataName: "Sum of diff_value",
    dataFormat: MONEY,
    pageRow: 3,
    rowHeader: "Office",
    colHeader: "Category",
  };
  pivot.getCell("A1").value =
    "Difference value by office and category (refreshes from Registry on open)";
  pivot.getCell("A1").font = { bold: true, size: 13 };
  pivot.getCell("A3").value = "status";
  pivot.getCell("B3").value = "(All)";
  const top = spec.pageRow + 2;
  const offices = axisItems(fields[spec.rowField]!);
  const cats = axisItems(fields[spec.colField]!);
  const rowsAx = offices.length ? offices : ["(blank)"];
  const colsAx = cats.length ? cats : ["(blank)"];
  const [h, w] = bodySize(spec);
  if (h !== rowsAx.length + 3 || w !== colsAx.length + 2)
    throw new Error("pivot layout mismatch");
  pivot.getCell(top, 1).value = spec.dataName;
  pivot.getCell(top, 2).value = spec.colHeader;
  pivot.getCell(top + 1, 1).value = spec.rowHeader;
  colsAx.forEach((c, j) => (pivot.getCell(top + 1, 2 + j).value = c));
  pivot.getCell(top + 1, 2 + colsAx.length).value = "Grand Total";
  const sum = new Map<string, number>();
  const has = new Set<string>();
  for (const r of reg) {
    for (const k of [
      `${r.office_id}|${r.category}`,
      `${r.office_id}|*`,
      `*|${r.category}`,
      "*|*",
    ]) {
      has.add(k);
      sum.set(k, (sum.get(k) ?? 0) + (r.diff_value_cents ?? 0));
    }
  }
  const put = (row: number, c: number, k: string) => {
    if (!has.has(k)) return;
    const cell = pivot.getCell(row, c);
    cell.value = sum.get(k)! / 100;
    cell.numFmt = MONEY;
  };
  [...rowsAx, "*"].forEach((o, i) => {
    const row = top + 2 + i;
    pivot.getCell(row, 1).value = o === "*" ? "Grand Total" : o;
    [...colsAx, "*"].forEach((c, j) => put(row, 2 + j, `${o}|${c}`));
  });
  pivot.getColumn(1).width = 18;
  for (let j = 2; j <= w; j++) pivot.getColumn(j).width = 16;
  // the data field's number format must be in styles.xml even when the template has no figures
  summary.getCell("D1").numFmt = MONEY;

  return addPivot(await bytes(wb), spec);
}
