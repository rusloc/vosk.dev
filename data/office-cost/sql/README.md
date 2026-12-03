# office_cost_demo: SQL

Schema, roles and functions of the Office cost showcase (`docs/office-cost/README.md`; its "Data contract" table is
the source of the names). Shared Supabase project `howpxpdnjjzdwqrgxkee`. **Written and reviewed 2026-12-03; 001–004
applied the same day** (001 through MCP, 002–004 by the owner in the Supabase SQL editor). **Loaded 2026-12-03**
(offices 12, products 1,000, `crm_stock` 236,304, submissions 283, `revision_lines` 226,458; the `registry` view reads
226,459). Both sets of proofs were run on the project and hold (results under "Proofs"); `get_advisors(security)` reads
zero lints. Open after the load ("Results on the project, after the load"): the reader's group query runs on a poor
plan (0.84 s). **`005-fixes.sql` (written 2026-12-03, dry-run, not applied yet)** fixes the other two findings: a
visitor's rejected file no longer changes another office or a closed month, and a try-it file is no longer `late`
after 2026-12-05 (see "Apply 005"). To undo: `drop schema office_cost_demo cascade;` then the three `drop role` lines.

## Before anything is loaded: the size

**57.5 MB loaded**, 11.5 % of the free plan's 500 MB.

| Object | Rows | Table | Indexes |
|---|---|---|---|
| `crm_stock` | 236,304 | 17 MB | 12 MB (primary key + month, office) |
| `revision_lines` | 226,458 | 15 MB | 13 MB (primary key + month, office + submission) |
| `products`, `offices`, `submissions` | 1,000 / 12 / 283 | under 0.4 MB together | |

How the figure was got (2026-12-03): the four files were applied to an in-memory Postgres (PGlite, 8 kB pages, as on
Supabase), the generator's real Parquet was loaded in primary key order, and `pg_total_relation_size` was read. It was
not measured on Supabase. Every try-it file accepted rewrites up to ~1,000 lines of one office x month; autovacuum
reuses that space. Rejected try-it files keep their errors (at most ~100 short entries each, 200 files a day, deleted
after 30 days): a few MB at the very worst.

**The database's size, measured on the project 2026-12-03 before 001:** 327.4 MB (343,297,171 bytes, 65.5 % of
500 MB; `mirelo_demo` 211 MB, `pnl_demo` 56 MB, `demo_sales` and `marketing_demo` 14 MB each, `ceo_digest_demo` 10 MB,
`qbo` 6.6 MB). After 001 (empty tables): 327.6 MB (343,477,395 bytes). After 002–004: 327.6 MB (343,551,123 bytes,
65.5 %). **Measured after the load, 2026-12-03: 385.0 MB (403,664,019 bytes, 77.0 %); this schema 57.4 MB
(60,211,200 bytes), as the dry run said.** That is under
the 450 MB line (90 %, past which the owner is
asked about Neon). The loader measures it for real before it writes anything, prints it, and refuses to load when the
other schemas plus 58 MB would pass 450 MB (`--force` overrides). To read it by hand:

```sql
select pg_size_pretty(pg_database_size(current_database()));
select n.nspname, pg_size_pretty(sum(pg_total_relation_size(c.oid))) from pg_class c
join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('r', 'm') and n.nspname not like 'pg\_%'
group by 1 order by sum(pg_total_relation_size(c.oid)) desc;
```

## Apply order

As `postgres`, through MCP `execute_sql` (not a migration: `schema_migrations` stays `qbo`'s). Every file is
idempotent and drops no table.

1. `001-schema.sql`: schema, the five tables, their indexes, the `registry` view.
2. `002-roles.sql`: the three roles (`NOLOGIN`), RLS on every table with its policies, the grants.
3. `003-functions.sql`: the flow's functions and their `EXECUTE` grants.
4. `004-comments.sql`: comments on the objects (optional).
5. `005-fixes.sql`: on the project, where 001–004 went in before 2026-12-03's fixes. A fresh apply of 001–004 already
   holds them; 005 after it changes nothing.
6. MCP `get_advisors(security)`: zero lints.

Rollback, before anything depends on it: `drop schema office_cost_demo cascade;` then
`drop role office_cost_loader; drop role office_cost_reader; drop role office_cost_n8n;`.

## Roles

| Role | Held by | May | May not |
|---|---|---|---|
| `office_cost_loader` | the owner's machine (`scripts/office-cost-load.ts`) | read and write the five tables, read the `registry` view (the load's checks), move the `submissions` id sequence | run any function; touch another schema |
| `office_cost_reader` | the site's server routes (`OFFICE_COST_DATABASE_URL`, Session pooler, port 5432) | `select` on `offices`, `products`, `crm_stock`, `revision_lines`, the `registry` view, and `submissions` **without `sender`** | write anything; read `sender`; run any function; touch another schema |
| `office_cost_n8n` | the n8n flow's Postgres credential (Session pooler, port 5432) | `execute` six functions: `fn_open_month`, `fn_ingest_revision`, `fn_month_registry`, `fn_month_status`, `fn_month_submissions`, `fn_purge_tryit` | read or write any table, view or sequence directly; run `fn_reset_tryit` |

`anon`, `authenticated` and `PUBLIC` have no `USAGE` on the schema and no grant in it; the schema is not on the Data API.

The reader's `select *` on `submissions` fails (`42501`), because one column is withheld: name the columns
(`submission_id, office_id, month, file_name, received_at, layout_version, status, errors, row_count`).

### Passwords (the owner, once, in the Supabase SQL editor)

Placeholders only. Never write a real password in this repo, a log or a chat.

```sql
alter role office_cost_loader login password '<generated, 32+ chars>';
alter role office_cost_reader login password '<generated, 32+ chars>';
alter role office_cost_n8n    login password '<generated, 32+ chars>';
```

Then the connection strings go where they are used and nowhere else: the loader's in the owner's `.env.local`
(`OFFICE_COST_LOAD_DATABASE_URL`), the reader's in Vercel (`OFFICE_COST_DATABASE_URL`), the n8n one in the n8n Postgres
credential. All three use the Session pooler, port 5432.

## Load (`scripts/office-cost-load.ts`)

    node --env-file=.env.local --import tsx scripts/office-cost-load.ts            # truncate, load, check
    node --env-file=.env.local --import tsx scripts/office-cost-load.ts --verify   # check only

As `office_cost_loader`, from the owner's machine. It reads `OFFICE_COST_LOAD_DATABASE_URL` (Session pooler, port
5432; a 6543 URL is refused) and prints no value from it. It measures the database first (see "the size"), truncates
the five tables and loads them in one transaction (`offices`, `products`, `crm_stock`, `submissions`,
`revision_lines`; the two big ones in primary key order), moves the `submissions` id sequence past the loaded ids, then
checks 20 figures against `data/office-cost/manifest.json`: the row counts, the book / counted / damaged totals, the
registry's lines and values by status, the open month and that it has no file, that no loaded file is as late as the
open month's end, and the sequence. Exit 0 = all equal. **A reload removes what the try-it wrote.**

What the load relies on:

- The load must leave **Nov 2026 with CRM rows and no submission**: the open month is the latest month in `crm_stock`.
- No loaded file may have `received_at` on or after 2026-12-01 UTC: `fn_reset_tryit()` treats later files as try-it files.
- The checks the load can fail on, by design: quantities >= 0, `month` on the first day, `book_qty` = opening +
  received - sold + transfer in - transfer out - written off, `manager_email` in lower case, units `pcs / box / kg / m`,
  at most one `accepted` file per office x month, a `rejected` file has at least one error, `errors` is `[]` otherwise.

## The flow's rules (constants at the top of `fn_ingest_revision`)

- **Open month:** the latest month in `crm_stock` (Nov 2026). A file for any other month is rejected.
- **Senders:** a file is taken from its office's own `manager_email`. **Office `OF03` is the public try-it office and
  takes a file from any sender.** A stranger sending for another office is rejected.
- **Attribution (005):** a rejected file from a stranger to an office, or for a month that is not open, is stored with
  `office_id` and `month` null: kept for the audit trail (the errors name the office and the month), counted by the
  flood guard, removed by the reset and the purge (by `received_at`), but in no office's status, file count or file
  list. An unknown office code with the open month keeps `month` (listed in the month, under no office), as before.
- **Flood guard:** 5 files per sender and 200 files in all per rolling 24 hours. Over the limit nothing is written; the
  call returns `status: "rejected"`, `submission_id: null` and one error saying so.
- **Limits:** 2,000 lines per file; 50 stored errors per rejected file.
- **Cells:** the Count table starts in column A (SKU = A, Counted qty = E, Damaged qty = F); a line's `row` is its
  Excel row, so the error names `E14`. Header errors name the cell the flow passes in `cells`, else the field's label.
- **The same file twice:** the second call supersedes the first and replaces its lines; the registry ends the same.
- **Late:** in a closed month, an office is `late` when its first good file arrived after the 5th day of the following
  month (UTC). In the open month an accepted file is always `sent` (005): the demo's open month never closes.
- **Try-it reset (owner):** `select office_cost_demo.fn_reset_tryit();` as `postgres`. It deletes every file of the
  open month and every file received after that month ended, with their lines, and returns the count.
- **Retention (owner's default, 2026-12-03):** a try-it file, its lines and its sender address are deleted 30 days
  after receipt. `pg_cron` is not on this project, so the n8n flow calls `select office_cost_demo.fn_purge_tryit();`
  once a day (returns the number of files removed). It is the reset's delete with an age (`fn_reset_tryit(interval
  '30 days')`), takes no argument so the n8n login cannot shorten the period, and never touches the loaded history. An
  accepted try-it file that ages out leaves its office `missing` for the open month again.

To flip a default, edit and re-run `003-functions.sql`: the try-it office, the two daily limits and the line / error
limits are the constants at the top of `fn_ingest_revision`; the 30 days is the one literal in `fn_purge_tryit`.

The payload and the result of `fn_ingest_revision` are documented above the function in `003-functions.sql`.

## Proofs

The full list, with the SQL, is at the foot of `002-roles.sql` and `003-functions.sql`. One block per MCP call; each
rolls back.

### Right after apply (before the load): other tenants' real rows, and the denials an empty table still proves

```sql
-- 1. Another tenant's REAL rows are out of reach, for all three roles: 42501 permission denied for schema
begin; set local role office_cost_reader; select count(*) from mirelo_demo.loan;        rollback;
begin; set local role office_cost_reader; select count(*) from cashflow_demo.ledger;    rollback;
begin; set local role office_cost_reader; select count(*) from qbo.dim_account;         rollback;
begin; set local role office_cost_reader; select count(*) from demo_sales.dim_channel;  rollback;
begin; set local role office_cost_reader; select count(*) from livechat.chat_messages;  rollback;
begin; set local role office_cost_n8n;    select count(*) from mirelo_demo.loan;        rollback;
begin; set local role office_cost_n8n;    select count(*) from qbo.dim_account;         rollback;
begin; set local role office_cost_loader; select count(*) from mirelo_demo.loan;        rollback;
begin; set local role office_cost_loader; select count(*) from qbo.dim_account;         rollback;

-- 2. n8n cannot write a table directly: 42501 (a privilege check, so it holds on an empty table too)
begin; set local role office_cost_n8n;
insert into office_cost_demo.submissions (file_name, sender, status, errors) values ('x', 'x@example.com', 'rejected', '[{"problem":"x"}]');
rollback;

-- 3. anon / authenticated have no usage: false, false. Functions: none is PUBLIC's or anon's (0 rows), six are n8n's.
select has_schema_privilege('anon', 'office_cost_demo', 'usage'), has_schema_privilege('authenticated', 'office_cost_demo', 'usage');
select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
  and (has_function_privilege('public', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'));
select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
  and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;

-- 4. The roles: no login yet, no bypassrls, no inherit; limits 4 / 5 / 30
select rolname, rolcanlogin, rolbypassrls, rolinherit, rolcreatedb, rolcreaterole, rolsuper, rolconnlimit
from pg_roles where rolname like 'office\_cost\_%' order by 1;
```

5. MCP `get_advisors(security)`: zero lints.

### After the load: the schema's own rows (an empty table proves nothing)

```sql
-- 6. The reader reads (rows: match 9598, shortage 220, surplus 27, not_counted 1, not_in_crm 1) and cannot write: 42501
begin; set local role office_cost_reader; select status, count(*) from office_cost_demo.registry where month = date '2026-10-01' group by 1; rollback;
begin; set local role office_cost_reader;
insert into office_cost_demo.offices (office_id, office_name, city, manager_email) values ('OF99', 'x', 'x', 'x@example.com');
rollback;
begin; set local role office_cost_reader; update office_cost_demo.products set unit_cost_cents = 0; rollback;
begin; set local role office_cost_reader; delete from office_cost_demo.revision_lines;              rollback;

-- 7. The reader cannot read a sender: 42501
begin; set local role office_cost_reader; select sender from office_cost_demo.submissions limit 1; rollback;

-- 8. n8n cannot touch a table or the view: 42501. Its functions answer: 12 rows (11 sent, 1 late); 9847; 13
begin; set local role office_cost_n8n; select count(*) from office_cost_demo.submissions; rollback;
begin; set local role office_cost_n8n; select count(*) from office_cost_demo.registry;    rollback;
begin; set local role office_cost_n8n; delete from office_cost_demo.revision_lines;       rollback;
begin; set local role office_cost_n8n; select * from office_cost_demo.fn_month_status(date '2026-10-01');               rollback;
begin; set local role office_cost_n8n; select count(*) from office_cost_demo.fn_month_registry(date '2026-10-01');     rollback;
begin; set local role office_cost_n8n; select count(*) from office_cost_demo.fn_month_submissions(date '2026-10-01');  rollback;

-- 9. Nobody runs what it was not given: 42501 each
begin; set local role office_cost_reader; select office_cost_demo.fn_open_month();   rollback;
begin; set local role office_cost_reader; select office_cost_demo.fn_purge_tryit();  rollback;
begin; set local role office_cost_loader; select office_cost_demo.fn_open_month();   rollback;
begin; set local role office_cost_n8n;    select office_cost_demo.fn_reset_tryit();  rollback;

-- 10. The purge leaves the loaded history alone: returns 0, and the count is still 283
begin; set local role office_cost_n8n; select office_cost_demo.fn_purge_tryit(); rollback;
select count(*) from office_cost_demo.submissions;
```

11. MCP `get_advisors(security)` again: zero lints.

Dry run, 2026-12-03 (twice: when written, and after the review with the generator's real rows): the four files were
applied twice to an in-memory Postgres, the Parquet was loaded (every constraint held), and proofs 2, 3 and 6–10, an
accepted file, a rejection, the purge at 0 and at 31 days and the owner's reset were exercised: every denial was
`42501`, the registry's totals equalled the manifest's. Proofs 1, 4, 5 and 11 and everything about Supabase itself can
only be shown on the project.

### Results on the project, 2026-12-03 (after 002–004, tables empty, read-only checks)

- **Objects.** Three roles. RLS on all five tables, two policies each (`office_cost_loader_all` for all,
  `office_cost_reader_select` for select; 002's check G). `registry` is `security_invoker`. Eight functions, all owned
  by `postgres`, all with `search_path=office_cost_demo, pg_temp`; six are `SECURITY DEFINER`, `fn_parse_revision_lines`
  and `fn_reset_tryit` are invoker. Comments present (schema, six relations, eight functions, the three roles).
- **Proof 1 (002's C), other tenants' real rows.** All three roles x `mirelo_demo.loan` (613,738 rows),
  `cashflow_demo.ledger` (2,838), `qbo.dim_account` (33), `demo_sales.dim_channel` (6), `livechat.chat_messages` (20):
  15 of 15 `42501 permission denied for schema`.
- **Proof 2 and the own-schema denials an empty table still proves.** n8n on `submissions`, `crm_stock`, `registry`:
  `42501`. Reader on `submissions.sender`: `42501` (column ACL: nine columns, not `sender`). Reader and loader on
  `fn_open_month()`, everyone on `fn_reset_tryit` and `fn_parse_revision_lines`: `42501`. n8n's four read functions
  answer (null / 0 rows on the empty tables).
- **Proof 3 (002's F, 003's A).** `anon`, `authenticated`, `PUBLIC`, `service_role`: no `USAGE`. `EXECUTE`: exactly the
  six for `office_cost_n8n`; none for reader, loader, `PUBLIC`, `anon`, `authenticated`.
- **Proof 4 (002's E).** `rolcanlogin`, `rolbypassrls`, `rolinherit`, `rolcreatedb`, `rolcreaterole`, `rolsuper` all
  false; limits 4 / 5 / 30 (loader / n8n / reader); `pg_db_role_setting` equals 002 (timeouts 10min / 30s / 15s,
  `search_path`, the reader's `default_transaction_read_only=on`, n8n's 60s idle-in-transaction).
- **002's D, the sweep.** `office_cost_demo` and `public` only; `public` 0 / 0; loader 6 / 5, reader 6 / 0, n8n 0 / 0.
- **Function bodies.** `md5(prosrc)` of all eight equals the bodies in `003-functions.sql` (the database holds them
  with CRLF line ends, as pasted; no effect). So: 30 days, 5 per sender, 200 per 24 hours, try-it office `OF03`.
- **Proof 5.** `get_advisors(security)`: zero lints.
- **Test note.** Call a function in the select list when proving a denial (`select fn_open_month();`). Wrapped as
  `select count(*) from (select fn_open_month()) x` the planner drops the unused call and no privilege check runs: a
  false "allowed".

### Results on the project, 2026-12-03 (after the load, on the schema's own rows)

Every call was a read, or a write inside `begin; … rollback;`. After the last one the tables read as loaded: 283
submissions (276 accepted, 6 rejected, 1 superseded), 226,458 lines, no file for Nov 2026. The `submissions` id
sequence moved from 283 to 288 (a sequence does not roll back); the loader's check is "past the loaded ids", so it holds.

- **Proof 6 (002's A), the reader.** As `office_cost_reader`: `crm_stock` 236,304, `registry` 226,459, `revision_lines`
  226,458, `offices` 12, `products` 1,000, `submissions` by its nine named columns 283. Oct 2026 registry: match 9,598,
  shortage 220, surplus 27, not_counted 1, not_in_crm 1 (9,847, as expected). `insert into offices`: `42501`.
  **The `update products` and `delete from revision_lines` lines were not run**: the MCP session declined both
  statements (an update and a delete with no `where`), so those two denials are shown by the catalog only:
  `has_table_privilege` is false for insert, update, delete and truncate on all five tables and the view, and the
  reader holds no column-level update. The owner can run the two lines in the SQL editor to close this.
- **Proof 7.** Reader `select sender from submissions`: `42501`. `select *`: `42501`.
- **Proof 8 (002's B), n8n.** `submissions`, `crm_stock`, `registry`: `42501` each on real rows.
  `delete from revision_lines` was not sent (the same kind of statement the session had just declined); the catalog
  shows no privilege of any kind for `office_cost_n8n` on the six relations. Its functions answer:
  `fn_month_status(date '2026-10-01')` 12 rows (11 `sent`, `OF09` `late`, received 2026-11-07; `OF07` has 2 files);
  `fn_month_registry(date '2026-10-01')` 9,847; `fn_month_submissions(date '2026-10-01')` 13; `fn_open_month()`
  2026-11-01.
- **Proof 9.** Reader on `fn_open_month()` and `fn_purge_tryit()`, loader on `fn_open_month()`, n8n on
  `fn_reset_tryit()`: `42501` each.
- **003's C, an accepted try-it file** (as n8n, rolled back): `OF03`, month `2026-11-30`, sender
  `Jane Visitor <jane.visitor@example.org>`, four real SKUs (one count sent as text). Returned
  `{submission_id, status: "accepted", errors: [], summary}`; `summary` = lines 4, match 2, shortage 1, surplus 1,
  not_counted 872, not_in_crm 0, `shortage_value_cents` 530, `surplus_value_cents` 3975, `top` = the two lines that
  differ, largest first, each with `sku, product_name, unit, book_qty, counted_qty, diff_qty, diff_value_cents, status`.
  In the same transaction: `fn_month_registry(date '2026-11-01', 'OF03')` 876 rows (4 + 872), `fn_month_status` reads
  `OF03` `sent`, and `fn_month_submissions` shows the sender as `j***@example.org`.
- **003's D, rejections** (as n8n, rolled back). A bad file for `OF03`: `status: "rejected"`, `summary: null`, a
  `submission_id`, four errors on sheet `Revision`: `E14` (text in a count), `F15` (-1), `A16` (unknown SKU), `A17`
  (the SKU twice, "first in row 14"). A visitor sending for `OF05`: rejected, "This address is not the registered
  sender for office OF05." (`sheet` and `cell` null). A file for `2026-10-31`: rejected, "Month 2026-10 is not open
  for counts. The open month is 2026-11." (cell `Month`, no `cells` passed).
- **Proof 10, the purge.** `fn_purge_tryit()` as n8n returns 0 on the loaded data and 0 right after a try-it file;
  submissions 283 and lines 226,458 before and after.
- **Proof 11.** `get_advisors(security)`: zero lints. `get_advisors(performance)`, this schema: two INFO lints, the
  foreign keys `crm_stock_sku_fkey` and `revision_lines_sku_fkey` have no covering index (nothing joins from a
  product to its rows; left as they are).

**The site's queries** (`src/lib/office-cost/queries.ts`), `explain analyze` as `office_cost_reader`, warm cache; the
reader's `statement_timeout` is 15 s:

| Query | Oct 2026 | Nov 2026 (open, no file) |
|---|---|---|
| CRM span (min / max month) | 0.9 ms | same |
| files of the month | 0.3 ms | under 1 ms |
| registry groups (office x category x status) | **838 ms** | 0.5 ms |
| registry lines that differ (top 2,000) | 47 ms | 0.4 ms |

Nothing is over 2 s. **The group query is on a poor plan, though:** the same SQL as `postgres` takes 107 ms. The
policies read `using (current_user = 'office_cost_reader')`; the planner gives that test its default 0.5 %, expects 51
lines of the month where there are 9,846, and picks a merge join on `submission_id` that throws away 4,056,729 row
pairs. The policies are already `to office_cost_reader` / `to office_cost_loader`, so `using (true)` would say the
same and plan like `postgres`. Not changed here (no DDL in this pass).

**Open, found on the round trip:** 1 and 2 are fixed by `005-fixes.sql` (see "Apply 005"); 3 is by design.

1. **A visitor can change what another office or a closed month shows.** The stranger's rejected file for `OF05` is
   stored under `OF05` x Nov 2026: `fn_month_status` then reads `OF05` as `rejected`, 1 file, where it was `missing`.
   The rejected file for `2026-10-31` is stored under Oct 2026: that month then lists 14 files, not 13, and `OF03`'s
   Oct row reads 2 files with a December `last_received_at` (its status stays `sent`, the registry stays 9,847). Both
   go with the next reset or after 30 days, and the flood guard caps them at 5 per sender.
2. **After 2026-12-05 every try-it file reads `late`:** the deadline is the 5th day of the month after the open month,
   and the open month stays Nov 2026.
3. **The open month's registry is empty for the reader until a file is accepted** (the view lists an office x month
   only once it has an accepted file): the web report's Nov 2026 groups and lines are 0 rows today, by the view's design.

## Apply 005 (`005-fixes.sql`, written 2026-12-03)

**What it changes.** `fn_ingest_revision` and `fn_month_status` are replaced (`create or replace`, the same
signatures, owner `postgres`, `SECURITY DEFINER`, `search_path = office_cost_demo, pg_temp`); the `EXECUTE` grants are
re-issued exactly as 003 leaves them; four comments are updated; one guarded `update` detaches any try-it file the flow
already stored under an office or month it should not have (only rejected files received after the open month ended,
so the loaded history is never touched; `UPDATE 0` when there are none, and on any second run).

1. A rejected file from a stranger to an office (not its `manager_email`, not `OF03`), or for a readable month that is
   not the open month, is stored with `office_id` and `month` null. The reply jsonb is the same (`submission_id`,
   `status`, `errors`, `summary`), and so are the error texts and the flood guard.
2. In the open month an accepted file is `sent`, whatever its date; closed months keep the 5-day rule. The site mirrors
   it in `src/lib/office-cost/shape.ts` (`officeStatus`); its Files tab reads `where month = …`, so the detached files
   drop out of it with no query change.

**Safe on the loaded data:** yes. No table is dropped, altered or rewritten; the 283 loaded files keep their office and
month. Paste the whole file in the SQL editor as `postgres`; nothing to re-run after it (no reload, no 003 / 004).

**Dry run, 2026-12-03** (PGlite in memory, the generator's Parquet): (A) the project's path, 001, 002, the pre-005
003, 004 and the load, then two try-it files under the old functions, then 005 twice; (B) the new 001–004 twice, 005
twice, the load, then the proofs.

| Check | Result |
|---|---|
| A. Old functions: a stranger's file for `OF05` | `OF05` Nov 2026 `rejected`, 1 file (the bug) |
| A. Old functions: `OF03` file for `2026-10-31` | Oct 2026 lists 14 files (the bug) |
| A. After 005 | both rows `office_id` / `month` null; `OF05` `missing`, 0 files; Oct 13 files (`fn_month_submissions` and the reader's Files query); `OF03` Oct 1 file, `last_received_at` 2026-11-01 |
| A. 005's update run again | 0 rows |
| B. Stranger's file for `OF05` | reply rejected, "This address is not the registered sender for office OF05.", a `submission_id`; stored null / null; `OF05` Nov `missing`, 0 files; Nov lists 0 files |
| B. `OF03` visitor, month `2026-10-31` | reply rejected, "Month 2026-10 is not open for counts. The open month is 2026-11." (cell `Month`); Oct still 13 files (13 before); `OF03` Oct row unchanged |
| B. `OF05`'s own manager, month `2026-10-31` | still rejected (the same month error); stored null / null; `OF05` Oct unchanged (`sent`, 1 file) |
| B. `OF05`'s manager, open month, an unknown SKU | stored under `OF05` x Nov; `OF05` Nov `rejected`, 1 file (an office's own bad file still counts) |
| B. A valid `OF03` file | accepted; `OF03` Nov `sent`; still `sent` with `received_at` moved to 2027-03-01 |
| B. Closed months | Oct 2026: 11 `sent`, 1 `late`, as loaded; 8 `late` office-months across the 23 closed months |
| B. Unknown office `OF99`, open month | `office_id` null, `month` Nov (unchanged behaviour) |
| B. Flood guard | the same sender: 5 stored, the 6th `submission_id` null, "Too many files from this address…" |
| B. `fn_reset_tryit()` | removes the detached files too (by `received_at`) |
| A and B. `EXECUTE` | `office_cost_n8n`: the six; `PUBLIC`, `anon`, `authenticated`, the reader, the loader: none; reader on `fn_month_status` and loader on `fn_ingest_revision`: `42501`; both functions `SECURITY DEFINER`, owner `postgres`, `search_path=office_cost_demo, pg_temp` |

**Proofs on the project, after the paste** (run as `postgres` in the SQL editor; each block rolls back):

```sql
-- a. EXECUTE unchanged: the six for n8n; 0 rows for the rest
select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
  and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;
select p.proname, r from pg_proc p
cross join unnest(array['public', 'anon', 'authenticated', 'office_cost_reader', 'office_cost_loader']) r
where p.pronamespace = 'office_cost_demo'::regnamespace and has_function_privilege(r, p.oid, 'execute');

-- b. A stranger's OF05 file: rejected; OF05 Nov stays missing, 0 files
begin; set local role office_cost_n8n;
select office_cost_demo.fn_ingest_revision('{"office_id":"OF05","month":"2026-11-30","file_name":"t.xlsx","sender":"visitor@example.org","layout_version":"v1","lines":[{"sku":"SKU-00001","counted_qty":1,"row":8}]}'::jsonb);
select office_id, status, files from office_cost_demo.fn_month_status(date '2026-11-01') where office_id = 'OF05';
rollback;

-- c. A closed-month file: rejected; Oct 2026 still lists 13 files
begin; set local role office_cost_n8n;
select office_cost_demo.fn_ingest_revision('{"office_id":"OF03","month":"2026-10-31","file_name":"t.xlsx","sender":"visitor@example.org","layout_version":"v1","lines":[{"sku":"SKU-00001","counted_qty":1,"row":8}]}'::jsonb);
select count(*) from office_cost_demo.fn_month_submissions(date '2026-10-01');
rollback;

-- d. A valid OF03 file: accepted, OF03 Nov `sent`, and still `sent` when dated March 2027
--    (SKU-00001 must be one OF03 stocks; any SKU is accepted, an unstocked one is just not_in_crm)
begin;
select office_cost_demo.fn_ingest_revision('{"office_id":"OF03","month":"2026-11-30","file_name":"t.xlsx","sender":"visitor@example.org","layout_version":"v1","lines":[{"sku":"SKU-00001","counted_qty":1,"row":8}]}'::jsonb) ->> 'status';
update office_cost_demo.submissions set received_at = timestamptz '2027-03-01 12:00+00'
where office_id = 'OF03' and month = date '2026-11-01';
select office_id, status from office_cost_demo.fn_month_status(date '2026-11-01') where office_id = 'OF03';
rollback;
```

Then MCP `get_advisors(security)`: zero lints.
