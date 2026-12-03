import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { SchemaElement } from "hyparquet";
import { parquetReadObjects } from "hyparquet";
import { parquetWriteBuffer } from "hyparquet-writer";
import { checkCompany } from "./lib/office-cost/checks";
import {
  masterWorkbook,
  revisionWorkbook,
  type RevisionLineIn,
} from "./lib/office-cost/excel";
import {
  LOADED_MONTHS,
  MONTHS,
  OPEN_MONTH,
  SEED,
  generate,
  registry,
  totals,
  type Totals,
} from "./lib/office-cost/generate";

// The "Office cost" showcase's data and Excel files (docs/office-cost/README.md, "Build"). Seeded and deterministic:
// generates the synthetic company, checks every invariant (any failure: exit 1, nothing written), then writes
//   data/office-cost/parquet/*.parquet + data/office-cost/manifest.json + data/office-cost/checks/control-totals.csv
//   data/office-cost/templates/office-cost-master-template.xlsx
//   public/samples/office-cost/*.xlsx (two office files for Nov 2026, one with errors, the Oct 2026 master)
// Run by the author, not by `next build`:
//
//     node --import tsx scripts/office-cost-build.ts

const ROOT = resolve(__dirname, "..");
const DATA = join(ROOT, "data/office-cost");
const PARQUET = join(DATA, "parquet");
const SAMPLES = join(ROOT, "public/samples/office-cost");
const MASTER_MONTH = "2026-10-01";

const fail = (msg: string): never => {
  console.error(`FAIL ${msg}`);
  process.exit(1);
};

type Kind = "str" | "int" | "bigint" | "bool" | "date" | "ts" | "json";
type Columns = Record<string, Kind | `${Kind}?`>;
const ELEMENT: Record<Kind, Omit<SchemaElement, "name" | "repetition_type">> = {
  str: { type: "BYTE_ARRAY", converted_type: "UTF8" },
  int: { type: "INT32" },
  bigint: { type: "INT64" },
  bool: { type: "BOOLEAN" },
  date: { type: "INT32", converted_type: "DATE" },
  ts: { type: "INT64", converted_type: "TIMESTAMP_MILLIS" },
  json: { type: "BYTE_ARRAY", converted_type: "JSON" },
};

const TABLES = {
  offices: {
    office_id: "str",
    office_name: "str",
    city: "str",
    manager_email: "str",
    sends_late: "bool",
  },
  products: {
    sku: "str",
    product_name: "str",
    category: "str",
    unit: "str",
    unit_cost_cents: "int",
  },
  crm_stock: {
    office_id: "str",
    sku: "str",
    month: "date",
    opening_qty: "int",
    received_qty: "int",
    sold_qty: "int",
    transfer_in_qty: "int",
    transfer_out_qty: "int",
    written_off_qty: "int",
    book_qty: "int",
  },
  submissions: {
    submission_id: "bigint",
    office_id: "str",
    month: "date",
    file_name: "str",
    sender: "str",
    received_at: "ts",
    layout_version: "str",
    status: "str",
    errors: "json",
    row_count: "int",
  },
  revision_lines: {
    submission_id: "bigint",
    office_id: "str",
    sku: "str",
    month: "date",
    counted_qty: "int",
    damaged_qty: "int",
    comment: "str?",
  },
} satisfies Record<string, Columns>;
type TableName = keyof typeof TABLES;

function parquet(name: TableName, rows: Record<string, unknown>[]) {
  const cols = Object.entries(TABLES[name] as Columns);
  const schema: SchemaElement[] = [
    { name: "root", num_children: cols.length },
    ...cols.map(([col, k]) => {
      const kind = k.replace("?", "") as Kind;
      return {
        name: col,
        ...ELEMENT[kind],
        repetition_type: k.endsWith("?") ? "OPTIONAL" : "REQUIRED",
      } as SchemaElement;
    }),
  ];
  const columnData = cols.map(([col, k]) => ({
    name: col,
    data: rows.map((r) => {
      const v = r[col];
      if (k.startsWith("date")) return new Date(`${String(v)}T00:00:00Z`);
      if (k.startsWith("bigint")) return BigInt(v as number);
      return v ?? null;
    }),
  }));
  const buf = Buffer.from(
    parquetWriteBuffer({
      columnData,
      schema,
      statistics: false,
      rowGroupSize: 250_000,
      createdBy: "vosk.dev scripts/office-cost-build.ts",
    } as Parameters<typeof parquetWriteBuffer>[0]),
  );
  return {
    name: `${name}.parquet`,
    buf,
    rows: rows.length,
    columns: Object.fromEntries(cols),
  };
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)} MB`;
function dirBytes(dir: string): number {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true }))
    n += e.isDirectory()
      ? dirBytes(join(dir, e.name))
      : statSync(join(dir, e.name)).size;
  return n;
}

async function main() {
  const c = generate(SEED);
  const problems = checkCompany(c);
  if (problems.length) {
    for (const p of problems.slice(0, 40)) console.error(`  ${p}`);
    fail(`${problems.length} invariant(s) broken`);
  }
  const reg = registry(c);
  const byMonth = totals(c, reg, (_, m) => m);
  const byOfficeMonth = totals(c, reg, (o, m) => `${o}|${m}`);
  const total = [...byMonth.values()].reduce<Totals>(
    (t, x) => {
      for (const k of Object.keys(t) as (keyof Totals)[]) t[k] += x[k];
      return t;
    },
    Object.fromEntries(
      Object.keys(byMonth.get(MONTHS[0]!)!).map((k) => [k, 0]),
    ) as unknown as Totals,
  );
  const storyCount = (s: string) =>
    c.counts.filter((x) => x.story === s && x.month !== OPEN_MONTH).length;
  console.log(
    `generated: ${c.crm.length} CRM rows, ${c.counts.length} count lines, ${c.submissions.length} files, ${c.revisionLines.length} revision lines, ${reg.length} registry rows`,
  );
  console.log(
    `stories (loaded months): shrinkage ${storyCount("shrinkage")}, steady ${storyCount("steady_shrinkage")}, surplus ${storyCount("surplus")}, damaged ${storyCount("damaged")}, mis-coded ${storyCount("miscoded_missing")}`,
  );

  // ---------- Parquet + manifest + checks ----------
  const files = [
    parquet("offices", c.offices as unknown as Record<string, unknown>[]),
    parquet("products", c.products as unknown as Record<string, unknown>[]),
    parquet("crm_stock", c.crm as unknown as Record<string, unknown>[]),
    parquet(
      "submissions",
      c.submissions as unknown as Record<string, unknown>[],
    ),
    parquet(
      "revision_lines",
      c.revisionLines as unknown as Record<string, unknown>[],
    ),
  ];
  // read back what was written: row counts and two sums must survive the round trip
  for (const f of files) {
    const ab = f.buf.buffer.slice(
      f.buf.byteOffset,
      f.buf.byteOffset + f.buf.byteLength,
    );
    const back = (await parquetReadObjects({ file: ab })) as Record<
      string,
      unknown
    >[];
    if (back.length !== f.rows)
      fail(`${f.name}: read back ${back.length} rows of ${f.rows}`);
    if (f.name === "crm_stock.parquet") {
      const s = back.reduce((n, r) => n + Number(r.book_qty), 0);
      if (s !== total.book_qty)
        fail(`crm_stock.parquet: book_qty ${s} ≠ ${total.book_qty}`);
      if (!(back[0]!.month instanceof Date))
        fail("crm_stock.parquet: month is not a DATE");
    }
    if (f.name === "revision_lines.parquet") {
      const s = back.reduce((n, r) => n + Number(r.counted_qty), 0);
      if (s !== total.counted_qty)
        fail(`revision_lines.parquet: counted_qty ${s} ≠ ${total.counted_qty}`);
    }
  }

  const manifest = {
    dataset: "office-cost/1",
    seed: c.seed,
    generated_at: new Date().toISOString(),
    generator: "scripts/office-cost-build.ts",
    currency: "USD",
    money: "integer cents",
    months: {
      first: MONTHS[0],
      last: OPEN_MONTH,
      loaded: [LOADED_MONTHS[0], LOADED_MONTHS.at(-1)],
      open: OPEN_MONTH,
    },
    rules: {
      registry:
        "data/office-cost/sql/001 view: not_counted = CRM line the accepted file left blank (count, damaged, diff null); not_in_crm = counted SKU with no CRM line (book 0)",
      damaged:
        "damaged units are part of counted_qty; written off in the next month's CRM",
      corrections:
        "a shortage is written off and a surplus booked as received in the next month's CRM",
    },
    rows: {
      offices: c.offices.length,
      products: c.products.length,
      crm_stock: c.crm.length,
      submissions: c.submissions.length,
      revision_lines: c.revisionLines.length,
      registry: reg.length,
    },
    files: files.map((f) => ({
      name: f.name,
      rows: f.rows,
      bytes: f.buf.byteLength,
      sha256: createHash("sha256").update(f.buf).digest("hex"),
      columns: f.columns,
    })),
    stories: c.stories,
    control: {
      total,
      by_month: MONTHS.map((m) => ({ month: m, ...byMonth.get(m)! })),
    },
  };
  const csvCols = [
    "crm_lines",
    "registry_lines",
    "revision_lines",
    "book_qty",
    "counted_qty",
    "shortage_lines",
    "surplus_lines",
    "shortage_value_cents",
    "surplus_value_cents",
    "diff_value_cents",
  ] as const;
  const csv = [
    ["office_id", "month", ...csvCols].join(","),
    ...c.offices.flatMap((o) =>
      MONTHS.map((m) => {
        const t = byOfficeMonth.get(`${o.office_id}|${m}`)!;
        return [o.office_id, m, ...csvCols.map((k) => t[k])].join(",");
      }),
    ),
  ].join("\n");

  // ---------- Excel ----------
  const product = new Map(c.products.map((p) => [p.sku, p]));
  const office = (id: string) => c.offices.find((o) => o.office_id === id)!;
  const countOf = new Map(
    c.counts.map((x) => [`${x.office_id}|${x.sku}|${x.month}`, x]),
  );
  const officeLines = (
    id: string,
    month: string,
    filled: boolean,
  ): RevisionLineIn[] =>
    c.crm
      .filter((r) => r.office_id === id && r.month === month)
      .map((r) => {
        const p = product.get(r.sku)!;
        const n = countOf.get(`${id}|${r.sku}|${month}`)!;
        return {
          sku: r.sku,
          product_name: p.product_name,
          unit: p.unit,
          book_qty: r.book_qty,
          ...(filled
            ? {
                counted: n.counted_qty,
                damaged: n.damaged_qty || null,
                comment: n.comment,
              }
            : {}),
        };
      });
  const countDate = new Date(Date.UTC(2026, 10, 30));
  const of03 = officeLines("OF03", OPEN_MONTH, true);
  const of07 = officeLines("OF07", OPEN_MONTH, true);
  // OF07's deliberate errors: a wrong office code, text in a count cell, a negative count
  const ERR_TEXT = 11;
  const ERR_NEG = 39;
  of07[ERR_TEXT]!.counted = "12 pcs";
  of07[ERR_NEG]!.counted = -3;
  const excel: [string, Buffer][] = [
    [
      join(SAMPLES, "office-cost-revision-OF03-2026-11.xlsx"),
      await revisionWorkbook({
        office: office("OF03"),
        month: OPEN_MONTH,
        lines: officeLines("OF03", OPEN_MONTH, false),
      }),
    ],
    [
      join(SAMPLES, "office-cost-revision-OF03-2026-11-filled.xlsx"),
      await revisionWorkbook({
        office: office("OF03"),
        month: OPEN_MONTH,
        lines: of03,
        countedBy: "R. Hale",
        countDate,
      }),
    ],
    [
      join(SAMPLES, "office-cost-revision-OF07-2026-11-errors.xlsx"),
      await revisionWorkbook({
        office: office("OF07"),
        month: OPEN_MONTH,
        lines: of07,
        officeCode: "OF17",
        countedBy: "T. Brook",
        countDate,
      }),
    ],
    [
      join(SAMPLES, "office-cost-master-2026-10.xlsx"),
      await masterWorkbook({
        month: MASTER_MONTH,
        officeCount: c.offices.length,
        registry: registry(c, [MASTER_MONTH]),
        submissions: c.submissions.filter((s) => s.month === MASTER_MONTH),
      }),
    ],
    [
      join(DATA, "templates/office-cost-master-template.xlsx"),
      await masterWorkbook({
        month: null,
        officeCount: c.offices.length,
        registry: [],
        submissions: [],
      }),
    ],
  ];
  const discrepancies = of03.filter(
    (l) => l.counted !== l.book_qty || l.damaged,
  ).length;

  // ---------- write (only now: every check passed) ----------
  for (const d of [
    PARQUET,
    join(DATA, "checks"),
    join(DATA, "templates"),
    SAMPLES,
  ])
    mkdirSync(d, { recursive: true });
  for (const f of files) writeFileSync(join(PARQUET, f.name), f.buf);
  writeFileSync(
    join(DATA, "manifest.json"),
    `${JSON.stringify(manifest, null, 1)}\n`,
  );
  writeFileSync(join(DATA, "checks/control-totals.csv"), `${csv}\n`);
  for (const [p, b] of excel) writeFileSync(p, b);

  for (const f of files)
    console.log(
      `  ${f.name.padEnd(24)} ${String(f.rows).padStart(7)} rows ${mb(f.buf.byteLength).padStart(9)}`,
    );
  for (const [p, b] of excel)
    console.log(
      `  ${p.slice(ROOT.length + 1).padEnd(70)} ${mb(b.byteLength).padStart(9)}`,
    );
  console.log(
    `  OF03 filled: ${discrepancies} lines differ from the book; OF07 errors: B2 = OF17, E${8 + ERR_TEXT} = "12 pcs", E${8 + ERR_NEG} = -3`,
  );
  console.log(`  total: ${JSON.stringify(total)}`);
  console.log(
    `  data/office-cost ${mb(dirBytes(DATA))} (parquet ${mb(dirBytes(PARQUET))}), public/samples/office-cost ${mb(dirBytes(SAMPLES))}`,
  );
  console.log("ALL PASS");
}

main().catch((e: unknown) =>
  fail(e instanceof Error ? (e.stack ?? e.message) : String(e)),
);
