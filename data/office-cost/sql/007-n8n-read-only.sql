-- office_cost_demo 007 — office_cost_n8n becomes read-only (owner, 2026-12-03).
--
-- ⚠ APPLY ONLY AT GO-LIVE, AFTER THE n8n SWITCH: the Excel route must already write visitors' counts to the Google
-- Sheet and call fn_book_stock (006), and the flow's daily fn_purge_tryit call must be gone. Applied earlier, the
-- live flow's ingest and purge nodes fail with 42501.
--
-- Run after 006, as `postgres` (the owner pastes it in the Supabase SQL editor). Idempotent. Nothing is dropped: the
-- two write functions stay in the schema, owned by `postgres`, executable by `postgres` alone (as fn_reset_tryit
-- always was). After this, office_cost_n8n can run only the six STABLE read functions:
--   fn_book_stock, fn_offices_skus, fn_open_month, fn_month_registry, fn_month_status, fn_month_submissions.
--
-- ⚠ 003 and 005 re-grant the two write functions when re-run. After any re-run of either, run this file again.
--
-- To undo (back to the emailed-file flow):
--   grant execute on function office_cost_demo.fn_ingest_revision(jsonb) to office_cost_n8n;
--   grant execute on function office_cost_demo.fn_purge_tryit()          to office_cost_n8n;
--   alter role office_cost_n8n reset default_transaction_read_only;

-- 1. The write functions: the ingest (inserts files and lines) and the daily purge (deletes try-it files).
revoke all on function office_cost_demo.fn_ingest_revision(jsonb) from office_cost_n8n;
revoke all on function office_cost_demo.fn_purge_tryit()          from office_cost_n8n;

-- 2. A guard rail on top of the grants, not the boundary: every session of the login starts read-only, so a write is
--    refused (25006) even inside a SECURITY DEFINER function. 002 left it off because the ingest wrote. It applies at
--    LOGIN only: the n8n credential picks it up on its next connection, and `set role` in a test does not exercise it.
alter role office_cost_n8n set default_transaction_read_only = on;

comment on role office_cost_n8n is
    'The n8n Office cost flow: EXECUTE on the read-only fn_* functions of office_cost_demo only (book stock lookup, catalogue, month registry / status / submissions), no table privileges, no write function since 007. Must never be granted anything outside office_cost_demo.';

-- 3. THE OWNER'S CALL, once, by hand — not run by this file. With the purge gone from the flow nothing deletes the
--    try-it files any more, and the 30-day retention of a visitor's sender address still has to be kept. Check, then
--    clear what the try-it wrote (the loaded history is never touched; Nov 2026 goes back to open and empty):
--      select count(*) from office_cost_demo.submissions
--      where month = date '2026-11-01' or received_at >= timestamptz '2026-12-01 00:00+00';   -- 0 on 2026-12-03
--      select office_cost_demo.fn_reset_tryit();                                              -- returns the files removed
--    Leave it out only if the site should keep showing those files; then the retention promise needs another keeper.

-- ---------------------------------------------------------------------------
-- Acceptance — after the paste, as `postgres`; every block rolls back.
-- ---------------------------------------------------------------------------
-- A. EXECUTE (expected: exactly the six read functions named above; then 0 rows):
--      select p.proname, p.provolatile from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
--        and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;      -- provolatile 's' on all six
--      select p.proname, r from pg_proc p
--      cross join unnest(array['public', 'anon', 'authenticated', 'office_cost_reader', 'office_cost_loader']) r
--      where p.pronamespace = 'office_cost_demo'::regnamespace and has_function_privilege(r, p.oid, 'execute');
-- B. The writes are refused, as n8n (expected: 42501 permission denied for function, each):
--      begin; set local role office_cost_n8n;
--      select office_cost_demo.fn_ingest_revision('{"office_id":"OF03","month":"2026-11-30","file_name":"t.xlsx","sender":"visitor@example.org","layout_version":"v1","lines":[{"sku":"SKU-00002","counted_qty":1,"row":8}]}'::jsonb);
--      rollback;
--      begin; set local role office_cost_n8n; select office_cost_demo.fn_purge_tryit(); rollback;
--      begin; set local role office_cost_n8n; select office_cost_demo.fn_reset_tryit(); rollback;
--    and nothing was written (expected: 283, the loaded count, when the try-it is clear):
--      select count(*) from office_cost_demo.submissions;
-- C. The reads still answer, as n8n (expected: 3 rows; 12 rows):
--      begin; set local role office_cost_n8n;
--      select * from office_cost_demo.fn_book_stock('OF03', date '2026-11-01', array['SKU-00002', 'SKU-00003', 'SKU-00007']);
--      select * from office_cost_demo.fn_month_status(date '2026-10-01');
--      rollback;
-- D. The guard rail is stored (expected: default_transaction_read_only=on among the settings):
--      select rolconfig from pg_roles where rolname = 'office_cost_n8n';
-- E. MCP get_advisors(security) → zero lints.
