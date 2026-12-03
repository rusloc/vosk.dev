import { parquetReadObjects } from "hyparquet";
import type { Sql } from "postgres";
import { batchInsert, parquetDir, runLoader } from "./lib/load-report";

// Loads data/office-cost/parquet (scripts/office-cost-build.ts, seed 20261203) into Supabase schema `office_cost_demo`,
// then checks what landed against data/office-cost/manifest.json: row counts, the registry's control totals, the open
// month, the id sequence. Run from the owner's machine only, as office_cost_loader (Session pooler, port 5432):
//
//     node --env-file=.env.local --import tsx scripts/office-cost-load.ts            # truncate, load, check
//     node --env-file=.env.local --import tsx scripts/office-cost-load.ts --verify   # check only
//     … --force                                                                      # load past the 450 MB line
//
// Node reads .env.local; this script never prints a value from it. Nothing here runs in the site.
// A load removes what the try-it wrote (it truncates `submissions`). The SQL side: data/office-cost/sql/README.md.

const ENV_VAR = "OFFICE_COST_LOAD_DATABASE_URL";
// In foreign key order. The two big tables go in primary key order, which keeps their indexes about 2 MB smaller each.
const TABLES = [
  "offices",
  "products",
  "crm_stock",
  "submissions",
  "revision_lines",
] as const;
type Table = (typeof TABLES)[number];
const BY_KEY: readonly Table[] = ["crm_stock", "revision_lines"];

// CLAUDE.md, 2026-12-01: a report goes to Neon, not here, once the shared database would pass 90 % of the 500 MB.
const LIMIT_MB = 450;
const LOAD_MB = 58; // this schema loaded: 57.5 MB on a local Postgres (data/office-cost/sql/README.md)

const data = parquetDir(new URL("../data/office-cost/", import.meta.url));
const day = (d: unknown) => (d as Date).toISOString().slice(0, 10);
const mb = (bytes: unknown) => Math.round(Number(bytes) / 1024 / 1024);

interface Manifest {
  months: { open: string };
  rows: Record<Table | "registry", number>;
  control: { total: Record<string, number> };
}
const manifest = async () => (await data.json("manifest.json")) as Manifest;

async function rows(table: Table): Promise<Record<string, unknown>[]> {
  const read = (await parquetReadObjects({
    file: await data.bytes(`parquet/${table}.parquet`),
  })) as Record<string, unknown>[];
  // A date as text: no time zone can move it. Only the tables that have a month (offices / products have none).
  for (const r of read) if (r.month instanceof Date) r.month = day(r.month);
  if (BY_KEY.includes(table)) {
    const key = (r: Record<string, unknown>) =>
      `${String(r.office_id)}|${String(r.sku)}|${String(r.month)}`;
    read.sort((a, b) => (key(a) < key(b) ? -1 : 1));
  }
  return read;
}

async function load(sql: Sql): Promise<void> {
  const [size] = await sql<{ db: string; own: string }[]>`
    select pg_database_size(current_database()) as db
         , (select coalesce(sum(pg_total_relation_size(c.oid)), 0) from pg_class c
            where c.relnamespace = 'office_cost_demo'::regnamespace and c.relkind = 'r') as own`;
  const others = mb(Number(size?.db) - Number(size?.own));
  console.log(
    `database before the load: ${mb(size?.db)} MB (${others} MB without office_cost_demo); about ${others + LOAD_MB} MB after, the line is ${LIMIT_MB} MB`,
  );
  if (others + LOAD_MB > LIMIT_MB && !process.argv.includes("--force"))
    throw new Error(
      `the load would pass ${LIMIT_MB} MB (90 % of the plan): nothing was loaded. Ask the owner (Neon), or re-run with --force`,
    );

  const insert = batchInsert();
  await sql.begin(async (tx) => {
    await tx`truncate ${tx([...TABLES])}`;
    for (const table of TABLES) {
      const read = await rows(table);
      const first = read[0];
      if (!first) throw new Error(`${table}.parquet is empty`);
      const prepared =
        table === "submissions"
          ? read.map((r) => ({ ...r, errors: tx.json(r.errors as never) }))
          : read;
      await insert(tx, table, Object.keys(first), prepared);
      console.log(`${table}: ${read.length} rows`);
    }
    // The ids came from the generator: move the identity past them, or the first try-it file hits a duplicate key.
    await tx`select setval('submissions_submission_id_seq', (select max(submission_id) from submissions))`;
  });
  // ANALYZE needs the tables' owner (postgres); the loader is not, so it would only warn, once per table.
  console.log(
    "planner statistics: run `analyze` on the five tables as postgres (SQL editor), or leave it to autovacuum",
  );
}

/** What is in the database against the manifest. Returns the checks that fail. */
async function verify(sql: Sql): Promise<string[]> {
  const m = await manifest();
  const t = m.control.total;
  const [got] = await sql<Record<string, string | boolean>[]>`
    select
         (select count(*) from offices)                                   as offices
        ,(select count(*) from products)                                  as products
        ,(select count(*) from crm_stock)                                 as crm_stock
        ,(select count(*) from submissions)                               as submissions
        ,(select count(*) from revision_lines)                            as revision_lines
        ,(select sum(book_qty) from crm_stock)                            as book_qty
        ,(select sum(counted_qty) from revision_lines)                    as counted_qty
        ,(select sum(damaged_qty) from revision_lines)                    as damaged_qty
        ,(select max(month)::text from crm_stock)                         as open_month
        ,(select count(*) from submissions s
          where s.month = (select max(month) from crm_stock))             as open_month_files
        ,(select coalesce(max(s.received_at) < ((select max(month) from crm_stock) + interval '1 month') at time zone 'UTC', false)
          from submissions s)                                             as history_before_open_end
        ,(select last_value >= (select max(submission_id) from submissions)
          from submissions_submission_id_seq)                             as sequence_past_ids`;
  const [reg] = await sql<Record<string, string>[]>`
    select
         count(*)                                                         as registry
        ,count(*) filter (where status = 'shortage')                      as shortage_lines
        ,count(*) filter (where status = 'surplus')                       as surplus_lines
        ,count(*) filter (where status = 'not_counted')                   as not_counted_lines
        ,count(*) filter (where status = 'not_in_crm')                    as not_in_crm_lines
        ,coalesce(sum(diff_value_cents) filter (where status = 'shortage'), 0) as shortage_value_cents
        ,coalesce(sum(diff_value_cents) filter (where status = 'surplus'), 0)  as surplus_value_cents
        ,coalesce(sum(diff_value_cents), 0)                               as diff_value_cents
    from registry`;

  const expected: [string, unknown, unknown][] = [
    ...TABLES.map((x): [string, unknown, unknown] => [x, got?.[x], m.rows[x]]),
    ["book_qty", got?.book_qty, t.book_qty],
    ["counted_qty", got?.counted_qty, t.counted_qty],
    ["damaged_qty", got?.damaged_qty, t.damaged_qty],
    ["registry", reg?.registry, m.rows.registry],
    ...[
      "shortage_lines",
      "surplus_lines",
      "not_counted_lines",
      "not_in_crm_lines",
      "shortage_value_cents",
      "surplus_value_cents",
      "diff_value_cents",
    ].map((k): [string, unknown, unknown] => [k, reg?.[k], t[k]]),
    ["open month", got?.open_month, m.months.open],
    ["files of the open month", got?.open_month_files, 0],
    [
      "every loaded file is older than the open month's end",
      got?.history_before_open_end,
      true,
    ],
    ["id sequence is past the loaded ids", got?.sequence_past_ids, true],
  ];
  const failures = expected
    .filter(([, actual, want]) => String(actual) !== String(want))
    .map(
      ([name, actual, want]) =>
        `${name}: ${String(actual)}, expected ${String(want)}`,
    );
  console.log(
    `rows: ${TABLES.map((x) => `${x} ${String(got?.[x])}`).join(", ")}; registry ${String(reg?.registry)}`,
  );
  console.log(
    `checked ${expected.length} figures against the manifest, ${failures.length} differ`,
  );
  return failures;
}

// The Transaction pooler (6543) is refused, as in the site's server.ts: a load is one long transaction on one session.
const url = process.env[ENV_VAR];
let port = "";
try {
  port = url ? new URL(url).port : "";
} catch {
  // not a URL: the driver says so, without the value
}
if (port === "6543") {
  console.error(
    `${ENV_VAR} points at port 6543 (Transaction pooler): use the Session pooler, port 5432`,
  );
  process.exit(2);
}

runLoader({ envVar: ENV_VAR, load, verify });
