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

## Visitor counts in Google Sheets (12-03)

**Owner's decision, 2026-12-03:** the database stays exactly as loaded and a visitor never writes to it. A visitor's
counts go to a Google Sheet, written by the n8n flow; the flow only **reads** the CRM's book stock here to check them.
Two files, written 12-03, **not applied yet** (the owner pastes both in the Supabase SQL editor as `postgres`):

- **`006-book-stock-lookup.sql`** (any time; changes no table and no existing grant): two read functions for
  `office_cost_n8n`, both `STABLE`, `SECURITY DEFINER`, `search_path = office_cost_demo, pg_temp`, `EXECUTE` revoked
  from `PUBLIC`.
  - `office_cost_demo.fn_book_stock(p_office text, p_month date, p_skus text[])` returns
    `(office_code text, month date, sku text, product_name text, book_qty integer, unit_cost numeric, unit_cost_cents integer)`,
    one row per SKU the CRM lists for that office and month, ordered by `sku`. `month` may be any day of the month.
    SKUs are trimmed and upper-cased, a repeat comes back once. **A SKU is absent when it is unknown or when that
    office does not stock it that month** (OF03 stocks 876 of 1,000 in Nov 2026; `SKU-00001` is not one). Refused
    with `22023`: a null argument, an empty list, more than 50 SKUs, an unknown office, a month outside the loaded
    range (Dec 2024 – Nov 2026). `unit_cost` is in currency units and reaches n8n as text; calculate with
    `unit_cost_cents`.
  - `office_cost_demo.fn_offices_skus(p_office text default null, p_month date default null)` returns
    `(office_code, office_name, city, sku, product_name, category, unit)`, all text: offices x the SKUs each stocks, for
    the Google template's dropdowns. Defaults: every office, the open month (9,846 rows; OF03 alone 876).
- **`007-n8n-read-only.sql`** (**only at go-live, after the n8n switch**: the Excel route already writes to the sheet
  and the daily purge call is out of the flow): revokes `fn_ingest_revision` and `fn_purge_tryit` from
  `office_cost_n8n` and makes its sessions start read-only. Nothing is dropped. Re-run it after any re-run of 003 or
  005 (both re-grant the two). With the purge gone, the owner clears the try-it once by hand
  (`select office_cost_demo.fn_reset_tryit();`; 0 try-it files on 12-03), so no visitor address outlives its 30 days.

**Checked 12-03, read-only on the project** (no DDL run): the lookup's query for OF03 x Nov 2026 returns `SKU-00002`
35 / 3.13, `SKU-00003` 3 / 43.99, `SKU-00007` 2 / 15.06 and leaves out `SKU-00001`, `SKU-99999`, a null and a repeat;
50 SKUs give 44 rows in 11 ms on the primary key; the function's body, run as an anonymous block, refuses each bad
input with `22023`. Not proven until the paste: the function as created, and its grants. Database 385.0 MB
(403,688,595 bytes, 77.0 %), this schema 57.4 MB: unchanged, and 006 / 007 add no rows.

**Proofs after pasting 006** (as `postgres`; each block rolls back):

```sql
-- a. the lookup, as n8n: 3 rows (SKU-00002 35 / 3.13 / 313, SKU-00003 3 / 43.99 / 4399, SKU-00007 2 / 15.06 / 1506)
begin; set local role office_cost_n8n;
select * from office_cost_demo.fn_book_stock('of03 ', date '2026-11-30',
  array['SKU-00002', ' sku-00003 ', 'SKU-00002', null, 'SKU-99999', 'SKU-00001', 'SKU-00007']);
rollback;

-- b. refusals, as n8n: 22023 each (run one at a time)
begin; set local role office_cost_n8n;
select * from office_cost_demo.fn_book_stock('OF99', date '2026-11-01', array['SKU-00002']);
rollback;
begin; set local role office_cost_n8n;
select * from office_cost_demo.fn_book_stock('OF03', date '2026-12-01', array['SKU-00002']);
rollback;
begin; set local role office_cost_n8n;
select * from office_cost_demo.fn_book_stock('OF03', date '2026-11-01',
  (select array_agg('SKU-' || lpad(g::text, 5, '0')) from generate_series(1, 51) g));
rollback;

-- c. the catalogue, as n8n: 9846 and 12, then 876
begin; set local role office_cost_n8n;
select count(*), count(distinct office_code) from office_cost_demo.fn_offices_skus();
select count(*) from office_cost_demo.fn_offices_skus('OF03');
rollback;

-- d. EXECUTE: eight names for n8n; 0 rows for everyone else; n8n still reads no table (42501)
select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
  and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;
select p.proname, r from pg_proc p
cross join unnest(array['public', 'anon', 'authenticated', 'office_cost_reader', 'office_cost_loader']) r
where p.pronamespace = 'office_cost_demo'::regnamespace and has_function_privilege(r, p.oid, 'execute');
begin; set local role office_cost_n8n; select count(*) from office_cost_demo.crm_stock; rollback;
```

**Proofs after pasting 007** (go-live):

```sql
-- a. the writes are refused, as n8n: 42501 permission denied for function, each
begin; set local role office_cost_n8n;
select office_cost_demo.fn_ingest_revision('{"office_id":"OF03","month":"2026-11-30","file_name":"t.xlsx","sender":"visitor@example.org","layout_version":"v1","lines":[{"sku":"SKU-00002","counted_qty":1,"row":8}]}'::jsonb);
rollback;
begin; set local role office_cost_n8n; select office_cost_demo.fn_purge_tryit(); rollback;

-- b. the reads still answer, as n8n: 3 rows, then 12 rows
begin; set local role office_cost_n8n;
select * from office_cost_demo.fn_book_stock('OF03', date '2026-11-01', array['SKU-00002', 'SKU-00003', 'SKU-00007']);
select * from office_cost_demo.fn_month_status(date '2026-10-01');
rollback;

-- c. six names for n8n, all provolatile 's'; nothing was written (283); the read-only default is stored
select p.proname, p.provolatile from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
  and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;
select count(*) from office_cost_demo.submissions;
select rolconfig from pg_roles where rolname = 'office_cost_n8n';
```

After each paste: MCP `get_advisors(security)`, zero lints.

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

## Site: visitor counts tab

_Owner, 2026-12-03: visitors' counts no longer touch the database. The database stays read-only for the site
(`office_cost_reader`); the n8n flow writes visitors' rows to a public Google Sheet, kept 24 hours, and the web report
reads both sources._

- **Read:** `src/lib/office-cost/visitor-sheet.ts` fetches the sheet's `Counts` tab as CSV from
  `https://docs.google.com/spreadsheets/d/{id}/gviz/tq?tqx=out:csv&headers=1&sheet=Counts`. No credential, no Google
  SDK: the sheet is shared "anyone with the link can view". 4 s timeout, redirects refused (a sheet that stopped being
  public redirects to a sign-in page), 1 MB cap, Google's answer kept 60 s in Next's data cache. It never throws: a
  sheet that does not answer reads as "no rows".
- **Column contract, in this order:** `received_at` (ISO UTC, `Z`) | `submission_id` | `office_code` (`OF01`…`OF12`) |
  `month` (`YYYY-MM`) | `sku` | `product` | `book_qty` | `counted_qty` | `damaged_qty` | `diff_qty` | `diff_cost`
  (**dollars**, the site turns it into cents) | `verdict` (`match` / `short` / `over` / `unknown_sku` / `not_stocked` /
  `bad_row`) | `comment` | `sender` (masked; never sent to the browser). The header row is checked: with a tab name that
  does not exist Google answers with the first tab. A quantity or cost the flow cannot give is an empty cell.
  **Keep the cells plain text or plain numbers:** a date-formatted `received_at` or `month` fails the row, and in a
  column of mostly numbers Google's CSV drops the text cells.
- **Checks** (`visitor-counts.ts`, tests beside it): a row with any cell outside the contract is dropped, so are rows
  older than 24 hours or stamped more than 10 minutes ahead; at most the newest 1,000 rows; control and direction
  characters stripped, text cut (SKU 40, product 120, comment 300). Everything is shown as plain text.
- **Route:** `/api/office-cost/visitor-counts`, 60 s at the CDN, 404 while the sheet id is unset. The whole route now
  answers 404 to any query string (security review, finding 6), and a file's name and error text lose control and
  direction characters too (finding 5, `clip()` in `shape.ts`).
- **UI:** a "Visitor counts" tab in the report, beside Discrepancies and Files; absent while the source is off.
- **Env (Vercel, all optional, none secret, server-only):** `OFFICE_COST_VISITOR_SHEET_ID` (the id between `/d/` and
  `/edit`), `OFFICE_COST_TEMPLATE_SHEET_URL`, `OFFICE_COST_SUMMARY_SHEET_URL` (full `https://docs.google.com/spreadsheets/…`
  links). The tab needs the id. "Try it yourself" on the page switches to the sheet steps (Template › Add rows › Email ›
  Reply › Report) once the id and the template link are both set, at the next build; the summary link is added to the
  Reply step when set. A malformed value fails the build.

## n8n: visitor rows to Google Sheets

_Built 2026-12-03 on n8n.vosk.dev, all inactive / unpublished until the owner's go. Spreadsheet ids are not in this
repo; the owner has them (Vercel env above)._

- **Two public Google Sheets** in the demo inbox account's Drive, made by the one-off flow "Office cost – create the two
  sheets (one-off)":
  - "Office cost – count template": tab `Count` (`Office | Month | SKU | Counted | Damaged | Comment`, header frozen and
    protected, office dropdown OF01–OF12, month and SKU as text, four OF03 Nov 2026 example rows) and a protected tab
    `Products` (SKU, product, unit). Anyone with the link can edit; editors cannot share. Scratch space only: nothing in
    it is read automatically, and it is reset every hour.
  - "Office cost – visitor counts": tab `Counts` (gid 0) with the fixed contract `received_at | submission_id |
    office_code | month | sku | product | book_qty | counted_qty | damaged_qty | diff_qty | diff_cost | verdict |
    comment | sender`, written only by n8n with RAW values (text columns text, integers, `diff_cost` in dollars with 2
    decimals); tab `Summary` (gid 1): COUNTIFS/SUMIF table by office plus a pivot by office, month and verdict. Anyone
    with the link can view. Verdicts: `match`, `short`, `over`, `not_stocked` (a catalogue SKU the CRM does not list for
    that office and month), `unknown_sku`, `bad_row`. A row whose office is not OF01–OF12 is never written (the reply
    still lists it).
- **"Office cost – visitor rows"** (sub-flow): verified office-cost mail with no revision file and "office cost" in the
  subject. Reads rows pasted in the body (Gmail's HTML table, or tab-separated text; header optional), at most 50,
  checks each one, enforces 1,000 rows per rolling 24 hours (counted in the sheet; one notice per sender), reads book
  stock with `fn_book_stock` (read-only; one query, the lookup passed as one comma-free string), appends to `Counts`,
  replies with the rows as .xlsx and the sheet links. Comments: control and bidi characters stripped, 300 characters,
  a leading `= + - @` gets `'`. Sender masked (`k***@gmail.com`). Successful runs are not saved.
- **"Office cost revision – to Google Sheets"**: the prepared replacement of the live Excel route
  (`WvqlqQUoUOSgynbB`, left as it is for rollback). Same file checks; any office; a rejected file gets the cells to fix;
  an accepted file's counted lines (at most 50, those that differ from the file's Book qty column first) go to the
  visitor rows flow. No `fn_ingest_revision`, no 30-day purge; the day-6 head-office registry run is kept (read-only).
- **Router** (`NEWtvOtSGRoE3XK2`): a saved, unpublished draft adds the `office-cost-rows` route and points the Excel
  route at the replacement. Same verification and caps as before (DMARC pass, 5 per sender, 150 replies a day).
- **"Office cost – purge visitor rows"** (hourly): deletes `Counts` rows older than 24 hours and resets the template.
- Go-live order: owner applies `006` (`fn_book_stock`) → one test of the visitor rows flow with the real lookup → publish visitor
  rows, the Excel replacement and the purge flow → publish the router draft → unpublish the old Excel flow (before
  `007` takes `fn_ingest_revision` and `fn_purge_tryit` from `office_cost_n8n`) → one real email per route.
