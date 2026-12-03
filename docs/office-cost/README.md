# Office cost: month-end stock revision, checked against the CRM

_Spec, 2026-12-03 (owner's brief). Status: data, Excel layouts and samples generated (2026-12-03, seed 20261203; the
master's PivotTable checked in Excel); SQL reviewed and dry-run on a local Postgres with the real rows (2026-12-03),
**001–004 applied to Supabase and loaded 2026-12-03** (12 offices, 1,000 products, 236,304 CRM rows, 283 files, 226,458 count lines; registry 226,459; database 385.0 MB, 77.0 %). The after-apply and after-load proofs hold on real rows (other tenants `42501` for all three roles; the reader reads and cannot write or see a sender; `office_cost_n8n` has its six functions and no table; an accepted and a rejected try-it file round-tripped and rolled back; zero security advisor lints). Open after the load: the reader's group query runs on a poor plan (0.84 s, 107 ms as `postgres`), a visitor's rejected file can mark another office or a closed month, and try-it files read `late` after 2026-12-05: both fixed by `005-fixes.sql` (dry-run 12-03, the owner pastes it; site mirror in `shape.ts`); see `data/office-cost/sql/README.md`. Nothing live on the site yet._

**Problem.** A company with 12 offices, each with its own warehouse. At every month end (EOM) each office counts its
stock and emails an Excel revision to head office. Head office checks the counts against the CRM's book stock by hand:
layouts differ, files come late or broken, and the cost of the gaps (shrinkage, surplus, write-offs) is found weeks later.

**Solution (the showcase).**
1. **One revision layout** for every office (`office-cost-revision-v1.xlsx`): prefilled with that office's SKU list from
   the CRM, so the office only types counts.
2. **An automated flow** (n8n): an office emails its file > the flow checks the layout and the values > a rejected file
   gets a reply naming the sheet, cell and problem > an accepted file is loaded into PostgreSQL and reconciled against
   the CRM's book stock > the office gets its discrepancies back > head office gets the **master Excel** for the month.
3. **One registry for head office, in two formats:** the master Excel with a **real PivotTable** (refreshes on open),
   and the database behind a **web UI** on vosk.dev (`/work/office-cost`, a custom JS report like the others).

**Owner's decisions (2026-12-03):** name "Office cost"; real PivotTable (template refreshes on open); `exceljs` as a
devDependency for the build scripts only; synthetic company of **12 offices × 1,000 SKUs × 24 months**; public try-it
through the n8n demo inbox, like the invoice parser.

## Synthetic company

- 12 offices `OF01`…`OF12`, each one warehouse, made-up city names, manager emails on `example.com`.
- 1,000 SKUs `SKU-00001`…`SKU-01000` in ~10 categories (e.g. office supplies, IT accessories, furniture parts,
  cleaning, packaging…), units `pcs` / `box` / `kg` / `m`, unit cost in **integer cents**.
- 24 months: **Dec 2024 – Nov 2026** (EOM dates). Not every office stocks every SKU (~70–90 % per office).
- CRM book stock per office × SKU × month: opening, received, sold, transferred in / out, written off, book closing
  (= opening + received − sold + in − out − written off; closing = next month's opening).
- Counts: most lines equal the book. Injected stories, deterministic (seeded): ~2 % of lines with small shrinkage,
  a few surpluses, damaged goods, one office with steady shrinkage in one category from a given month, one SKU counted
  under the wrong code, one office late every few months, a handful of rejected files (wrong office code, text in a
  count cell, a deleted column, last month's file resent).

## Data contract (shared by the generator, the SQL and the flow)

Schema `office_cost_demo`. Names below are the column names everywhere (Parquet, SQL, Excel Registry).

| Table | Grain | Columns |
|---|---|---|
| `offices` | office | `office_id` text PK (`OF01`), `office_name`, `city`, `manager_email`, `sends_late` bool |
| `products` | SKU | `sku` text PK (`SKU-00001`), `product_name`, `category`, `unit`, `unit_cost_cents` int |
| `crm_stock` | office × SKU × month | `office_id`, `sku`, `month` date (first day of month), `opening_qty`, `received_qty`, `sold_qty`, `transfer_in_qty`, `transfer_out_qty`, `written_off_qty`, `book_qty` (all int); PK (office_id, sku, month) |
| `submissions` | one emailed file | `submission_id` bigint identity PK, `office_id`, `month`, `file_name`, `sender`, `received_at` timestamptz, `layout_version` text, `status` (`accepted` / `rejected` / `superseded`), `errors` jsonb (list of `{sheet, cell, problem}`), `row_count` int |
| `revision_lines` | office × SKU × month, from the accepted submission | `submission_id`, `office_id`, `sku`, `month`, `counted_qty` int, `damaged_qty` int, `comment` text; PK (office_id, sku, month) |
| `registry` (view) | office × SKU × month | `month`, `office_id`, `office_name`, `city`, `sku`, `product_name`, `category`, `unit`, `unit_cost_cents`, `book_qty`, `counted_qty`, `damaged_qty`, `diff_qty` (= counted − book), `diff_value_cents` (= diff_qty × unit_cost), `status` (`match` / `shortage` / `surplus` / `not_counted` / `not_in_crm`) |

Pre-loaded months: all 24 months of CRM and counts are generated; the demo database is loaded with 23 accepted months
(Dec 2024 – Oct 2026) so the web UI has history, and **Nov 2026** is left open for the try-it flow.

## Excel layouts

- **Office revision** (`office-cost-revision-v1.xlsx`, one per office per month): sheet `Revision` with a header block
  (Office code, Month, Counted by, Count date; a hidden layout-version cell) and an Excel Table `Count`: `SKU`,
  `Product`, `Unit`, `Book qty` (read-only, from the CRM), `Counted qty`, `Damaged qty`, `Comment`. Data validation:
  whole numbers ≥ 0 in the count columns. Header and SKU columns locked. Sheet `Instructions`: five lines on how to fill
  and send it.
- **Master** (`office-cost-master-<yyyy-mm>.xlsx`, one per month for head office): `Summary` (offices sent / late /
  rejected, total shortage and surplus value), `Pivot` (a real PivotTable over `Registry`: rows office, columns category,
  values sum of `diff_value`, filter status; refresh on open), `Registry` (Excel Table with the registry view's columns,
  money in currency, not cents), `Exceptions` (top 50 lines by absolute value), `Submissions` (each file, its status and
  errors). One month is ~12K Registry rows; the full 24 months live in the database and the web UI.

## Files

- `scripts/office-cost-build.ts`: the generator (seeded, deterministic) > `data/office-cost/parquet/*.parquet` +
  `manifest.json` (row counts, control totals) + `data/office-cost/checks/` (control totals per office × month).
- `public/samples/office-cost/`: what visitors download: a clean office file for Nov 2026, one with errors, and a sample
  master for Oct 2026.
- `data/office-cost/sql/`: schema, roles, functions (001–004 applied and loaded 2026-12-03).
- `scripts/office-cost-load.ts`: the loader (`OFFICE_COST_LOAD_DATABASE_URL`; measures the database, loads, checks
  20 figures against the manifest).
- Later: the n8n workflow (`data/n8n/office-cost-*.json`, public copy), `src/lib/office-cost/`,
  `src/components/office-cost/`, `/api/office-cost/*`, the `work.ts` entry.

## Build

    node --import tsx scripts/office-cost-build.ts                                # checks, then writes everything below
    pnpm vitest run --project office-cost                                          # the generator's tests (also in pnpm test)
    pwsh -NoProfile -File scripts/lib/office-cost/excel-check.ps1                 # opens the files in Excel, read-only

- Code: `scripts/lib/office-cost/` (`generate.ts` the company and its stories, `checks.ts` the invariants, `excel.ts` the
  two layouts via exceljs, `pivot.ts` + `zip.ts` the PivotTable added to the master's zip: exceljs 4.4.0 writes none).
  Same seed, same bytes (every file re-packed with fixed timestamps); `generated_at` in the manifest is the only change.
- `data/office-cost/parquet/` (1.43 MB): `offices` 12, `products` 1,000, `crm_stock` 236,304, `submissions` 283,
  `revision_lines` 226,458 rows. `month` is a Parquet DATE, `received_at` a UTC timestamp, `errors` JSON,
  `submission_id` INT64 (explicit ids). `data/office-cost/manifest.json`: row counts, sha256, stories, control totals
  per month and in total; `checks/control-totals.csv`: office × month (money in cents).
- `data/office-cost/templates/office-cost-master-template.xlsx` (15 KB): empty tables (one blank row each), the
  PivotTable, the Summary formulas; for the n8n flow.
- `public/samples/office-cost/` (0.67 MB): `office-cost-revision-OF03-2026-11.xlsx` (blank counts),
  `…-OF03-2026-11-filled.xlsx` (25 lines differ from the book), `…-OF07-2026-11-errors.xlsx` (B2 = `OF17`,
  E19 = `12 pcs`, E47 = `-3`), each ~40 KB; `office-cost-master-2026-10.xlsx` (0.55 MB, 9,847 Registry rows).
- Office revision cells: header B2 office code, B3 month (`yyyy-mm` text), B4 counted by, B5 count date; layout version
  in hidden H1 (name `LayoutVersion`). The `Count` table's header is row 7, **its first data row is row 8**, columns
  A SKU, B Product, C Unit, D Book qty, E Counted qty, F Damaged qty, G Comment. Sheet protected without a password.
- A file is late from day 6 of the next month, 00:00 UTC (the SQL's rule). Damaged units are part of the count; a
  shortage or damage is written off, a surplus booked as received, in the next month's CRM.

## Roles (like the other reports; created `NOLOGIN`, the owner sets passwords)

- `office_cost_loader`: loads the generated data, from the owner's machine.
- `office_cost_reader`: the site's server routes, read-only on the schema (hardened like `cube_reader`).
- `office_cost_n8n`: the flow's Postgres credential; executes only the ingest / reconcile / master functions
  (`SECURITY DEFINER`, like `ceo_digest_n8n`), no direct table writes.

## Open

- **Apply the SQL** (`data/office-cost/sql/` 001–004, MCP `execute_sql`, then the "right after apply" proofs and
  `get_advisors(security)`): not done on 12-03, the session that reviewed it had no `execute_sql` tool.
- Database size, measured on the project after the load (2026-12-03): 385.0 MB, 77.0 %; this schema 57.4 MB. Under
  the 450 MB line. The loader measures before it writes and stops past the line.
- The owner's: the three passwords, `OFFICE_COST_LOAD_DATABASE_URL` in `.env.local`, the load, then the "after the
  load" proofs; Vercel env `OFFICE_COST_DATABASE_URL`; the n8n Postgres credential.
- Two defaults taken on 12-03, each one edit in `003-functions.sql` to flip: **OF03 is the public try-it office** (any
  sender; 5 files per sender and 200 in all per 24 hours), and **try-it files and their sender addresses are deleted 30
  days after receipt** (`fn_purge_tryit()`, called daily by the n8n flow: no `pg_cron` here).
- A try-it file's name and the text quoted in its errors come from a visitor: the web UI and the master Excel must
  treat them as untrusted text (or not show them for the open month).
- The page's copy and its price row (automation floor or project size): the owner's call when the page is drafted.
