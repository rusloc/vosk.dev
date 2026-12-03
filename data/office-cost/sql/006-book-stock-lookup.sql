-- office_cost_demo 006 — the READ the n8n flow needs once visitors' counts live in a Google Sheet (owner, 2026-12-03).
-- The database stays as loaded and a visitor never writes to it: the flow writes a visitor's rows to the sheet and
-- only looks up the CRM's book stock here to check them. Run after 001–005, as `postgres` (the owner pastes it in the
-- Supabase SQL editor: role / function DDL through MCP is declined). Idempotent (`create or replace`), no table is
-- touched, nothing is dropped, the six grants of 003 / 005 stay as they are. 007 takes the write functions away from
-- office_cost_n8n, later, at go-live.
--
--   fn_book_stock(p_office text, p_month date, p_skus text[])        → table   the book stock of those SKUs
--   fn_offices_skus(p_office text default null, p_month date default null) → table   offices x the SKUs each one
--                                                                      stocks (the Google template's dropdowns)
--
-- Rules, as in 003: SECURITY DEFINER, owned by `postgres` (the tables' owner, so RLS does not apply to it),
-- search_path pinned to `office_cost_demo, pg_temp`, no dynamic SQL (every input is only compared as a value),
-- EXECUTE revoked from PUBLIC and granted to office_cost_n8n alone. Both are STABLE and write nothing.
-- A month argument may be any day of the month (an EOM date or the first): it is moved to the first day.

set search_path = office_cost_demo;

-- ---------------------------------------------------------------- the book stock of up to 50 SKUs

-- One row per SKU the CRM lists for that office and month, ordered by sku. A SKU is ABSENT from the result when it is
-- not in the catalogue OR when that office does not stock it that month (the registry's `not_in_crm`): OF03 stocks
-- 876 of the 1,000 SKUs in Nov 2026, and SKU-00001 is not one of them. To tell the two apart, look the SKU up in
-- fn_offices_skus. SKUs are trimmed and upper-cased; a repeated SKU comes back once; a null or malformed element
-- matches nothing.
--   office_code      = offices.office_id (OF03)
--   month            = the first day of the month (2026-11-01)
--   unit_cost        = currency units, numeric(…,2) — a Postgres numeric reaches n8n as TEXT ("3.13") unless the node
--                      is told otherwise; for arithmetic use unit_cost_cents (an integer, exact, the registry's own)
-- Refusals (SQLSTATE 22023, the message names the reason and never repeats the input):
--   a null argument · no SKU or more than 50 · an office that does not exist · a month outside the loaded CRM range
--   (Dec 2024 – Nov 2026 on the project; read from crm_stock, not typed here).
create or replace function fn_book_stock(p_office text, p_month date, p_skus text[])
returns table (
    office_code     text,
    month           date,
    sku             text,
    product_name    text,
    book_qty        integer,
    unit_cost       numeric,
    unit_cost_cents integer
)
language plpgsql stable security definer
set search_path = office_cost_demo, pg_temp
as $$
#variable_conflict use_column
declare
    c_max_skus constant integer := 50;
    v_office   text;
    v_month    date;
    v_min      date;
    v_max      date;
    v_count    integer;
begin
    if p_office is null or p_month is null or p_skus is null then
        raise exception 'fn_book_stock: office, month and the SKU list are all required.' using errcode = '22023';
    end if;

    v_count := cardinality(p_skus);   -- every element of every dimension, so a nested array cannot pass the cap
    if v_count < 1 then
        raise exception 'fn_book_stock: the SKU list is empty.' using errcode = '22023';
    end if;
    if v_count > c_max_skus then
        raise exception 'fn_book_stock: at most % SKUs per call.', c_max_skus using errcode = '22023';
    end if;

    v_office := upper(btrim(p_office));
    if not exists (select 1 from offices o where o.office_id = v_office) then
        raise exception 'fn_book_stock: unknown office code.' using errcode = '22023';
    end if;

    if not isfinite(p_month) then
        raise exception 'fn_book_stock: the month is outside the loaded range.' using errcode = '22023';
    end if;
    v_month := date_trunc('month', p_month)::date;
    select min(c.month), max(c.month) into v_min, v_max from crm_stock c;
    if v_min is null or v_month < v_min or v_month > v_max then
        raise exception 'fn_book_stock: the month is outside the loaded range.' using errcode = '22023';
    end if;

    return query
    select
         c.office_id
        ,c.month
        ,c.sku
        ,p.product_name
        ,c.book_qty
        ,round(p.unit_cost_cents / 100.0, 2)
        ,p.unit_cost_cents
    from crm_stock c
    join products p on p.sku = c.sku
    where 1=1
        and c.office_id = v_office
        and c.month     = v_month
        and c.sku in (
            select distinct upper(btrim(u.s))
            from unnest(p_skus) as u(s)
            where u.s is not null
        )
    order by c.sku;
end;
$$;

-- ---------------------------------------------------------------- offices x the SKUs each one stocks

-- For building the Google template: the valid office codes and, per office, the SKUs the CRM lists for it in a month.
-- p_month null = the open month (fn_open_month(), Nov 2026); p_office null = every office.
-- One month, every office: 9,846 rows on the project (Nov 2026); one office: 716–894 (OF03: 876).
-- The office list alone:  select distinct office_code, office_name, city from fn_offices_skus() order by 1;
-- An unknown office or a month with no CRM rows returns no rows (no error). No manager_email here, on purpose.
create or replace function fn_offices_skus(p_office text default null, p_month date default null)
returns table (
    office_code  text,
    office_name  text,
    city         text,
    sku          text,
    product_name text,
    category     text,
    unit         text
)
language sql stable security definer
set search_path = office_cost_demo, pg_temp
as $$
    select
         c.office_id
        ,o.office_name
        ,o.city
        ,c.sku
        ,p.product_name
        ,p.category
        ,p.unit
    from crm_stock c
    join offices o  on o.office_id = c.office_id
    join products p on p.sku = c.sku
    where 1=1
        and c.month = coalesce(date_trunc('month', p_month)::date, (select max(m.month) from crm_stock m))
        and (p_office is null or c.office_id = upper(btrim(p_office)))
    order by c.office_id, c.sku;
$$;

-- ---------------------------------------------------------------- grants

-- Postgres grants EXECUTE on every new function to PUBLIC; take it away, then name the one role.
revoke all on function fn_book_stock(text, date, text[]) from public, anon, authenticated;
revoke all on function fn_offices_skus(text, date)       from public, anon, authenticated;

grant execute on function fn_book_stock(text, date, text[]) to office_cost_n8n;
grant execute on function fn_offices_skus(text, date)       to office_cost_n8n;
-- Not granted, on purpose: office_cost_reader (the site reads the tables it has) and office_cost_loader.

comment on function fn_book_stock(text, date, text[]) is
    'n8n flow, read-only: the CRM book stock of up to 50 SKUs for one office and month (office_code, month, sku, product_name, book_qty, unit_cost, unit_cost_cents). A SKU that is unknown or not stocked by that office that month is absent. Raises 22023 on a null argument, an empty or over-long list, an unknown office or a month outside the loaded range.';
comment on function fn_offices_skus(text, date) is
    'n8n flow, read-only: offices x the SKUs each one stocks in a month (default: the open month; default: every office), for the Google Sheets template''s dropdowns. No manager_email.';

reset search_path;

-- ---------------------------------------------------------------------------
-- Acceptance — after the paste, as `postgres` in the SQL editor; every block rolls back. (docs/office-cost/README.md,
-- "Visitor counts in Google Sheets", holds the same blocks with the expected rows.)
-- ---------------------------------------------------------------------------
-- A. EXECUTE: eight for office_cost_n8n (the six of 003 + these two); nobody else holds any (expected: 0 rows):
--      select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
--        and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;
--      select p.proname, r from pg_proc p
--      cross join unnest(array['public', 'anon', 'authenticated', 'office_cost_reader', 'office_cost_loader']) r
--      where p.pronamespace = 'office_cost_demo'::regnamespace and has_function_privilege(r, p.oid, 'execute');
-- B. As n8n, on real rows (expected: 3 rows — SKU-00002 35 / 3.13 / 313, SKU-00003 3 / 43.99 / 4399,
--    SKU-00007 2 / 15.06 / 1506; SKU-00001 (not stocked by OF03) and SKU-99999 (unknown) absent):
--      begin; set local role office_cost_n8n;
--      select * from office_cost_demo.fn_book_stock('of03 ', date '2026-11-30',
--        array['SKU-00002', ' sku-00003 ', 'SKU-00002', null, 'SKU-99999', 'SKU-00001', 'SKU-00007']);
--      rollback;
-- C. Refusals, as n8n (expected: 22023 each):
--      select office_cost_demo.fn_book_stock('OF99', date '2026-11-01', array['SKU-00002']);          unknown office
--      select office_cost_demo.fn_book_stock('OF03', date '2026-12-01', array['SKU-00002']);          month out of range
--      select office_cost_demo.fn_book_stock('OF03', date '2026-11-01', '{}'::text[]);                empty list
--      select office_cost_demo.fn_book_stock('OF03', date '2026-11-01',
--        (select array_agg('SKU-' || lpad(g::text, 5, '0')) from generate_series(1, 51) g));          51 SKUs
--    and exactly 50 pass:  … generate_series(1, 50) …   → 44 rows, no error.
-- D. The catalogue, as n8n (expected: 9846 / 12, then 876):
--      begin; set local role office_cost_n8n;
--      select count(*), count(distinct office_code) from office_cost_demo.fn_offices_skus();
--      select count(*) from office_cost_demo.fn_offices_skus('OF03');
--      rollback;
-- E. n8n still has no table (expected: 42501), and the reader cannot call the lookup (expected: 42501):
--      begin; set local role office_cost_n8n;    select count(*) from office_cost_demo.crm_stock; rollback;
--      begin; set local role office_cost_reader; select * from office_cost_demo.fn_offices_skus('OF03'); rollback;
-- F. MCP get_advisors(security) → zero lints.
