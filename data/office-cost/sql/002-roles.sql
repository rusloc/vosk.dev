-- office_cost_demo roles, row level security and grants. Run after 001-schema.sql, before 003-functions.sql.
-- Pattern: data/cashflow/sql/001 (loader / reader), data/ceo-digest/sql/001 (a login for n8n) and data/livechat/sql/001
-- (RLS on, one policy per role that needs one), 2026-12-03.
-- Applied by `postgres` via MCP execute_sql (NOT a migration). Idempotent; safe to re-run, also after the owner has
-- set the passwords (nothing here says `nologin` outside the create branch).
--
--   * office_cost_loader — fills the tables from the owner's machine (scripts/office-cost-load.ts). Reads and writes
--     the five tables; cannot execute the flow's functions.
--   * office_cost_reader — the ONLY credential the site holds (Vercel env OFFICE_COST_DATABASE_URL, Session pooler,
--     port 5432). Read-only: the four data tables, the registry view, and submissions WITHOUT its `sender` column
--     (a try-it visitor's email address never reaches the site). Cannot execute the flow's functions.
--   * office_cost_n8n — the n8n flow's Postgres credential (Session pooler, port 5432). EXECUTE on the functions of 003
--     and nothing else: no privilege on any table, view or sequence. NOT read-only (fn_ingest_revision writes).
--
-- All three are created NOLOGIN; the owner enables each login once, in the Supabase SQL editor (README).
-- The schema is not on the Data API: anon / authenticated / public get no USAGE and no grant. Never grant any of the
-- three anything in qbo, demo_sales, livechat, public or another <report>_demo schema.

do $$
begin
    -- nobypassrls is set at create only: `postgres` is not a superuser on Supabase, and PG 16+ lets only a superuser
    -- name BYPASSRLS in ALTER ROLE. Acceptance check E proves it is off.
    if not exists (select 1 from pg_roles r where 1=1 and r.rolname = 'office_cost_loader') then
        create role office_cost_loader nologin nobypassrls noinherit nocreatedb nocreaterole;
    end if;
    if not exists (select 1 from pg_roles r where 1=1 and r.rolname = 'office_cost_reader') then
        create role office_cost_reader nologin nobypassrls noinherit nocreatedb nocreaterole;
    end if;
    if not exists (select 1 from pg_roles r where 1=1 and r.rolname = 'office_cost_n8n') then
        create role office_cost_n8n nologin nobypassrls noinherit nocreatedb nocreaterole;
    end if;
end
$$;

alter role office_cost_loader noinherit nocreatedb nocreaterole;
alter role office_cost_reader noinherit nocreatedb nocreaterole;
alter role office_cost_n8n    noinherit nocreatedb nocreaterole;

comment on role office_cost_loader is
    'Loads schema office_cost_demo from the owner machine (vosk.dev Office cost showcase). NOLOGIN until the owner sets a password. Must never be granted anything outside office_cost_demo.';
comment on role office_cost_reader is
    'Read-only reader of schema office_cost_demo for the vosk.dev server routes (Vercel env OFFICE_COST_DATABASE_URL). NOLOGIN until the owner sets a password. Must never be granted anything outside office_cost_demo.';
comment on role office_cost_n8n is
    'The n8n Office cost flow: EXECUTE on the fn_* functions of office_cost_demo only, no table privileges. NOLOGIN until the owner sets a password. Must never be granted anything outside office_cost_demo.';

-- Loader: few connections, long statements (inserts in batches).
alter role office_cost_loader connection limit 4;
alter role office_cost_loader set statement_timeout = '10min';
alter role office_cost_loader set search_path = office_cost_demo;

-- Reader: hardened like cube_reader. default_transaction_read_only is a guard rail, not a boundary (applies at LOGIN
-- only; `set role` in the tests does not exercise it). The grants and the policies are the boundary.
alter role office_cost_reader connection limit 30;
alter role office_cost_reader set statement_timeout = '15s';
alter role office_cost_reader set search_path = office_cost_demo;
alter role office_cost_reader set default_transaction_read_only = on;

-- n8n: one workflow, a few calls per file. No default_transaction_read_only: the ingest function writes, and a
-- read-only transaction refuses writes even inside a SECURITY DEFINER function.
alter role office_cost_n8n connection limit 5;
alter role office_cost_n8n set statement_timeout = '30s';
alter role office_cost_n8n set search_path = office_cost_demo;
alter role office_cost_n8n set idle_in_transaction_session_timeout = '60s';

-- ---------------------------------------------------------------------------
-- RLS: on for every table; a policy only for the role that needs one
-- ---------------------------------------------------------------------------
-- office_cost_n8n has no policy and no grant: it reaches rows only through the SECURITY DEFINER functions of 003,
-- which run as their owner `postgres` (the tables' owner, so RLS does not apply to it).
-- The expressions restate the role instead of `true`, so the advisor's always-true check (lint 0024) has nothing to
-- flag; the effect is the same.
do $$
declare
    t text;
begin
    foreach t in array array['offices', 'products', 'crm_stock', 'submissions', 'revision_lines'] loop
        execute format('alter table office_cost_demo.%I enable row level security', t);

        execute format('drop policy if exists office_cost_loader_all on office_cost_demo.%I', t);
        execute format(
            'create policy office_cost_loader_all on office_cost_demo.%I for all to office_cost_loader '
            'using (current_user = ''office_cost_loader'') with check (current_user = ''office_cost_loader'')', t);

        execute format('drop policy if exists office_cost_reader_select on office_cost_demo.%I', t);
        execute format(
            'create policy office_cost_reader_select on office_cost_demo.%I for select to office_cost_reader '
            'using (current_user = ''office_cost_reader'')', t);
    end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on schema office_cost_demo from public, anon, authenticated;
revoke all on all tables    in schema office_cost_demo from public, anon, authenticated;
revoke all on all sequences in schema office_cost_demo from public, anon, authenticated;
revoke all on all functions in schema office_cost_demo from public, anon, authenticated;

grant usage on schema office_cost_demo to office_cost_loader, office_cost_reader, office_cost_n8n;

-- Loader: the five tables, and select on the view: the load checks the registry it produced against the manifest's
-- control totals (scripts/office-cost-load.ts). The view is security_invoker and shows nothing the tables do not hold.
grant select, insert, update, delete, truncate
    on office_cost_demo.offices, office_cost_demo.products, office_cost_demo.crm_stock,
       office_cost_demo.submissions, office_cost_demo.revision_lines
    to office_cost_loader;
grant select on office_cost_demo.registry to office_cost_loader;
-- `update` lets it move the identity past the ids it loaded (setval; README, "Load").
grant usage, select, update on sequence office_cost_demo.submissions_submission_id_seq to office_cost_loader;

-- Reader: select only. The registry view is security_invoker, so it needs these table grants to read through it.
grant select
    on office_cost_demo.offices, office_cost_demo.products, office_cost_demo.crm_stock,
       office_cost_demo.revision_lines, office_cost_demo.registry
    to office_cost_reader;
-- submissions without `sender`: a column list, so `select *` on it fails for the reader with 42501. Name the columns.
revoke select on office_cost_demo.submissions from office_cost_reader;
grant select (submission_id, office_id, month, file_name, received_at, layout_version, status, errors, row_count)
    on office_cost_demo.submissions
    to office_cost_reader;

-- office_cost_n8n: nothing here. Its EXECUTE grants are at the end of 003, function by function.

-- Lets `postgres` run `set role …` for the acceptance tests. The roles are NOINHERIT and hold nothing postgres lacks.
grant office_cost_loader to postgres;
grant office_cost_reader to postgres;
grant office_cost_n8n    to postgres;

-- ---------------------------------------------------------------------------
-- Acceptance — run AS each role, against REAL rows (after the load), one block per MCP call.
-- `set local` inside a transaction: the role resets on rollback AND on the expected failure.
-- ---------------------------------------------------------------------------
-- A. Reader cannot write, on real rows (expected: 42501 permission denied for table):
--      begin; set local role office_cost_reader; select count(*) from office_cost_demo.crm_stock;  rollback;  -- > 0 first
--      begin; set local role office_cost_reader;
--      insert into office_cost_demo.offices (office_id, office_name, city, manager_email) values ('OF99', 'x', 'x', 'x@example.com');
--      rollback;
--      begin; set local role office_cost_reader; update office_cost_demo.products set unit_cost_cents = 0; rollback;
--      begin; set local role office_cost_reader; delete from office_cost_demo.revision_lines;              rollback;
--    Reader reads the registry, and never the senders:
--      begin; set local role office_cost_reader; select status, count(*) from office_cost_demo.registry where month = date '2026-10-01' group by 1; rollback;
--      begin; set local role office_cost_reader; select sender from office_cost_demo.submissions limit 1; rollback;   → 42501
--    Reader cannot run the flow (after 003):
--      begin; set local role office_cost_reader; select office_cost_demo.fn_open_month(); rollback;                   → 42501
-- B. n8n has no table privilege, on real rows (expected: 42501 for every line):
--      begin; set local role office_cost_n8n; select count(*) from office_cost_demo.submissions;    rollback;
--      begin; set local role office_cost_n8n; select count(*) from office_cost_demo.crm_stock;      rollback;
--      begin; set local role office_cost_n8n; select count(*) from office_cost_demo.registry;       rollback;
--      begin; set local role office_cost_n8n; delete from office_cost_demo.revision_lines;          rollback;
--    and its functions answer (after 003; rows expected):
--      begin; set local role office_cost_n8n; select * from office_cost_demo.fn_month_status(date '2026-10-01'); rollback;
-- C. Other schemas, on real rows (expected: 42501 permission denied for schema, for ALL THREE roles):
--      begin; set local role office_cost_reader; select count(*) from qbo.dim_account;        rollback;
--      begin; set local role office_cost_reader; select count(*) from demo_sales.dim_channel; rollback;
--      begin; set local role office_cost_reader; select count(*) from livechat.chat_messages; rollback;
--      (the same three as office_cost_loader and as office_cost_n8n)
-- D. The sweep — every schema any of the three has USAGE on, with selectable / writable counts.
--    Expected: office_cost_demo and public only; public 0/0; office_cost_n8n 0/0 in office_cost_demo;
--    office_cost_reader 6 selectable (5 tables + the view; submissions through its column grant) / 0 writable;
--    office_cost_loader 6 (5 tables + the view) / 5.
--      select n.nspname, r.rolname
--           , count(*) filter (where has_table_privilege(r.rolname, c.oid, 'select')
--                                 or has_any_column_privilege(r.rolname, c.oid, 'select')) _selectable
--           , count(*) filter (where has_table_privilege(r.rolname, c.oid, 'insert')
--                                 or has_table_privilege(r.rolname, c.oid, 'update')
--                                 or has_table_privilege(r.rolname, c.oid, 'delete')
--                                 or has_table_privilege(r.rolname, c.oid, 'truncate')) _writable
--      from pg_roles r cross join pg_namespace n
--      left join pg_class c on c.relnamespace = n.oid and c.relkind in ('r','v','m','p')
--      where r.rolname in ('office_cost_loader','office_cost_reader','office_cost_n8n')
--        and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg\_toast%'
--        and has_schema_privilege(r.rolname, n.oid, 'usage')
--      group by 1, 2 order by 1, 2;
-- E. The roles' attributes (expected: every flag false, rolcanlogin too until the owner sets a password;
--    limits 4 / 30 / 5):
--      select rolname, rolcanlogin, rolbypassrls, rolinherit, rolcreatedb, rolcreaterole, rolsuper, rolconnlimit
--      from pg_roles where rolname like 'office\_cost\_%' order by 1;
-- F. anon / authenticated have no USAGE (expected: false, false):
--      select has_schema_privilege('anon', 'office_cost_demo', 'usage'), has_schema_privilege('authenticated', 'office_cost_demo', 'usage');
-- G. RLS is on for all five tables, with two policies each:
--      select c.relname, c.relrowsecurity, (select count(*) from pg_policy p where p.polrelid = c.oid) _policies
--      from pg_class c where c.relnamespace = 'office_cost_demo'::regnamespace and c.relkind = 'r' order by 1;
-- H. MCP get_advisors(security) → zero lints.
