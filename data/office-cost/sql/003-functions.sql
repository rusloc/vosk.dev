-- office_cost_demo functions — everything the n8n flow may do, as office_cost_n8n (which holds no table privilege).
-- Run after 001 and 002. Applied by `postgres` via MCP execute_sql (NOT a migration). Idempotent: drops and recreates.
--
--   fn_open_month()                          → date    the month the offices are sending now
--   fn_ingest_revision(p jsonb)              → jsonb   check one emailed file, store it accepted or rejected
--   fn_month_registry(p_month, p_office_id)  → setof registry   one month of the registry (the master Excel; one
--                                                      office's lines for its reply when p_office_id is given)
--   fn_month_status(p_month)                 → table   per office: sent / late / rejected / missing
--   fn_month_submissions(p_month)            → table   every file of the month (the master's Submissions sheet)
--   fn_purge_tryit()                         → integer deletes what the try-it wrote more than 30 days ago (the flow
--                                                      calls it once a day: pg_cron is not on this project)
--   fn_reset_tryit(p_older_than interval)    → integer OWNER ONLY: clears what the public try-it wrote (all of it
--                                                      by default)
--   fn_parse_revision_lines(p_lines jsonb)   → table   internal helper of fn_ingest_revision, granted to nobody
--
-- Rules every function follows:
--   * The six flow functions are SECURITY DEFINER, owned by `postgres` (the tables' owner, so RLS does not apply to
--     it), with search_path pinned to `office_cost_demo, pg_temp`. EXECUTE is revoked from PUBLIC and granted to
--     office_cost_n8n only, function by function, at the end of this file.
--   * No dynamic SQL. Every input is only ever compared or cast as a value after a regex check, so any payload is safe.
--   * A month argument may be any day of the month (an EOM date or the first): it is moved to the first day.
--
-- The demo rules, in one place (constants at the top of fn_ingest_revision):
--   * Open month = the latest month in crm_stock. The load holds CRM for Dec 2024 – Nov 2026 and counts up to
--     Oct 2026, so Nov 2026 is open; a file for any other month is rejected ("last month's file resent").
--   * Sender allowlist: a file is taken from its office's own manager_email (case-insensitive). The public try-it
--     office OF03 takes a file from ANY sender. Every other office refuses a stranger.
--   * A rejected file from a stranger to an office, or for a month that is not open, is stored with office_id and month
--     NULL (005, 2026-12-03): kept for the audit trail (its errors name the office and the month), counted by the flood
--     guard, but it belongs to no office x month, so no status, file count or file list shows it.
--   * Late: only a closed month has a deadline (the end of the 5th day of the following month, UTC). In the open month
--     an accepted file is `sent` whatever its date: the demo's open month never closes (005, 2026-12-03).
--   * Flood guard: at most 5 files per sender and 200 files in all per rolling 24 hours. A call over the limit
--     writes NOTHING and returns status 'rejected' with one error and submission_id null.
--   * A file may carry at most 2,000 lines; a rejected file stores at most 50 errors (plus one "and N more" line).
--   * Sheet cells: the Count table starts in column A — SKU = A, Counted qty = E, Damaged qty = F; a line's `row` is
--     its Excel row number, so a bad count in row 14 is cell 'E14'. If the layout moves, change the three constants.
--   * Retention (owner's default, 2026-12-03): what the flow wrote, a visitor's sender address with it, is deleted 30
--     days after it was received. The number is the one literal in fn_purge_tryit.

set search_path = office_cost_demo;

drop function if exists fn_ingest_revision(jsonb);
drop function if exists fn_parse_revision_lines(jsonb);
drop function if exists fn_month_registry(date, text);
drop function if exists fn_month_status(date);
drop function if exists fn_month_submissions(date);
drop function if exists fn_purge_tryit();
drop function if exists fn_reset_tryit(interval);
drop function if exists fn_open_month();

-- ---------------------------------------------------------------- the open month

create function fn_open_month()
returns date
language sql stable security definer
set search_path = office_cost_demo, pg_temp
as $$
    select max(c.month) from crm_stock c;
$$;

-- ---------------------------------------------------------------- internal: the lines of one file, read once

-- One row per non-empty line of the payload's `lines` array, values still as text so the caller can name what is
-- wrong with them. Security invoker and granted to nobody: only fn_ingest_revision (running as postgres) calls it.
create function fn_parse_revision_lines(p_lines jsonb)
returns table (
     line_no        integer   -- position in the array, from 1
    ,row_label      text      -- the Excel row number, null when the flow sent none
    ,sku            text      -- upper-cased, trimmed; '' when empty
    ,is_known       boolean   -- the SKU is in products
    ,sku_seq        integer   -- 1 = first line with this SKU, 2+ = a duplicate
    ,first_row      text      -- row_label of the first line with this SKU
    ,counted_txt    text      -- null = the cell is empty (the line is not counted)
    ,damaged_txt    text      -- null = the cell is empty (0)
    ,comment        text
)
language sql stable security invoker
set search_path = office_cost_demo, pg_temp
as $$
    with l as (
        select
             t.ord::int                                                                 _line_no
            ,case when t.e->>'row' ~ '^[0-9]{1,7}$' then t.e->>'row' end                _row_label
            ,upper(btrim(coalesce(t.e->>'sku', '')))                                    _sku
            ,nullif(btrim(t.e->>'counted_qty'), '')                                     _counted_txt
            ,nullif(btrim(t.e->>'damaged_qty'), '')                                     _damaged_txt
            ,nullif(left(btrim(t.e->>'comment'), 500), '')                              _comment
        from jsonb_array_elements(p_lines) with ordinality t(e, ord)
    )
    select
         l._line_no
        ,l._row_label
        ,l._sku
        ,p.sku is not null
        ,row_number() over (partition by l._sku order by l._line_no)::int
        ,first_value(l._row_label) over (partition by l._sku order by l._line_no)
        ,l._counted_txt
        ,l._damaged_txt
        ,l._comment
    from l
    left join products p on p.sku = l._sku
    where 1=1
        -- an entirely empty line (a blank row under the table) is not a line
        and not (l._sku = '' and l._counted_txt is null and l._damaged_txt is null and l._comment is null);
$$;

-- ---------------------------------------------------------------- ingest one file

-- p = {
--   "office_id": "OF03",                 the Office code cell
--   "month": "2026-11-30",               text 'YYYY-MM' or 'YYYY-MM-DD…'; only the first 7 characters are read, so
--                                        send the cell's own text, never a UTC-shifted timestamp
--   "file_name": "…xlsx", "sender": "who@example.com",   ('Name <who@example.com>' is accepted too)
--   "layout_version": "v1",              the hidden cell; null when the flow could not find it
--   "lines": [ {"sku": "SKU-00001", "counted_qty": 12, "damaged_qty": 0, "comment": null, "row": 14}, … ],
--   "cells":  {"office_id": "B2", "month": "B3", "layout_version": "H1"},      OPTIONAL: where the flow read the header
--                                        values, so a header error names its cell; without it the cell is the label
--   "errors": [ {"sheet": "Revision", "cell": "E12", "problem": "Column 'Counted qty' is missing"} ]   OPTIONAL: what
--                                        the flow itself found (a deleted column, a missing sheet); any entry rejects
-- }
-- A line whose counted_qty is empty is NOT stored: its SKU shows as `not_counted` in the registry. An empty
-- damaged_qty is 0. A count is a whole number 0…9,999,999 (a JSON number or digits as text); anything else is an error.
--
-- Returns {
--   "submission_id": 277 | null, "status": "accepted" | "rejected",
--   "errors": [ {"sheet", "cell", "problem"} ],
--   "summary": null when rejected, else {
--       "lines": counted lines stored, "match", "shortage", "surplus", "not_counted", "not_in_crm": line counts,
--       "shortage_value_cents": POSITIVE size of the shortages, "surplus_value_cents": positive size of the surpluses,
--       "top": up to 5 lines by |diff_value_cents| (sku, product_name, unit, book_qty, counted_qty, diff_qty,
--              diff_value_cents signed, status) }
-- }
-- Calling it twice with the same file is safe: the second call supersedes the first and replaces its lines, so the
-- registry ends the same (one extra `superseded` row in submissions; it counts against the sender's 5 a day).
create function fn_ingest_revision(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = office_cost_demo, pg_temp
as $$
declare
    c_tryit_office  constant text    := 'OF03';
    c_layout        constant text    := 'v1';
    c_sender_daily  constant integer := 5;
    c_total_daily   constant integer := 200;
    c_max_lines     constant integer := 2000;
    c_max_errors    constant integer := 50;
    c_col_sku       constant text    := 'A';
    c_col_counted   constant text    := 'E';
    c_col_damaged   constant text    := 'F';

    v_sender        text;
    v_office_in     text    := left(upper(btrim(coalesce(p->>'office_id', ''))), 20);
    v_month_in      text    := left(btrim(coalesce(p->>'month', '')), 30);
    v_layout        text    := left(btrim(p->>'layout_version'), 20);
    v_file          text    := left(coalesce(nullif(btrim(p->>'file_name'), ''), '(no file name)'), 200);
    v_lines         jsonb   := p->'lines';
    v_cell_office   text    := left(coalesce(p->'cells'->>'office_id', 'Office code'), 20);
    v_cell_month    text    := left(coalesce(p->'cells'->>'month', 'Month'), 20);
    v_cell_layout   text    := left(coalesce(p->'cells'->>'layout_version', 'Layout version'), 20);

    v_office        text;       -- the office, once known
    v_manager       text;
    v_month         date;       -- the month, once readable
    v_open          date;
    v_foreign       boolean := false;   -- a stranger's file for the office, or a month that is not open: stored unattributed
    v_by_sender     integer;
    v_total         integer;
    v_line_count    integer := 0;
    v_counted       integer := 0;
    v_error_count   integer := 0;
    v_errors        jsonb   := '[]'::jsonb;
    v_more          jsonb;
    v_id            bigint;
    v_stored        integer;
    v_summary       jsonb;
begin
    -- 'Name <who@example.com>' → 'who@example.com'
    v_sender := lower(btrim(coalesce(p->>'sender', '')));
    v_sender := left(coalesce(substring(v_sender from '<([^<>]+)>'), v_sender), 254);

    if position('@' in v_sender) < 2 then
        return jsonb_build_object(
            'submission_id', null, 'status', 'rejected', 'summary', null,
            'errors', jsonb_build_array(jsonb_build_object(
                'sheet', null, 'cell', null, 'problem', 'The sender address is missing, so the file was not taken.')));
    end if;

    -- One file at a time: the guard's counts and "one accepted file per office and month" cannot race.
    perform pg_advisory_xact_lock(hashtext('office_cost_demo.fn_ingest_revision'));

    -- ------------------------------------------------------------ flood guard (writes nothing when it trips)
    select
         count(*) filter (where lower(s.sender) = v_sender)
        ,count(*)
    into v_by_sender, v_total
    from submissions s
    where 1=1
        and s.received_at > now() - interval '24 hours';

    if v_by_sender >= c_sender_daily or v_total >= c_total_daily then
        return jsonb_build_object(
            'submission_id', null, 'status', 'rejected', 'summary', null,
            'errors', jsonb_build_array(jsonb_build_object(
                'sheet', null, 'cell', null,
                'problem', case
                    when v_by_sender >= c_sender_daily
                        then format('Too many files from this address: the demo takes %s in 24 hours. Try again tomorrow.', c_sender_daily)
                    else 'The demo has reached its limit of files for today. Try again tomorrow.'
                end)));
    end if;

    -- ------------------------------------------------------------ header
    v_open := fn_open_month();

    if v_layout is distinct from c_layout then
        v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', v_cell_layout, 'problem',
            format('Layout version "%s" is not supported. Use office-cost-revision-%s.xlsx as it was sent: no columns added, deleted or moved.',
                   coalesce(v_layout, ''), c_layout));
    end if;

    select o.office_id, o.manager_email
    into v_office, v_manager
    from offices o
    where 1=1
        and o.office_id = v_office_in;

    if v_office is null then
        v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', v_cell_office, 'problem',
            format('Office code "%s" is not known.', v_office_in));
    elsif v_sender <> lower(v_manager) and v_office <> c_tryit_office then
        v_foreign := true;
        v_errors := v_errors || jsonb_build_object('sheet', null, 'cell', null, 'problem',
            format('This address is not the registered sender for office %s.', v_office));
    end if;

    if v_month_in ~ '^(19|20)[0-9]{2}-(0[1-9]|1[0-2])' then
        v_month := make_date(substr(v_month_in, 1, 4)::int, substr(v_month_in, 6, 2)::int, 1);
    end if;

    if v_month is null then
        v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', v_cell_month, 'problem',
            format('Month "%s" could not be read. It must be a date in the counted month.', v_month_in));
    elsif v_month is distinct from v_open then
        v_foreign := true;
        v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', v_cell_month, 'problem',
            format('Month %s is not open for counts. The open month is %s.',
                   to_char(v_month, 'YYYY-MM'), coalesce(to_char(v_open, 'YYYY-MM'), 'not set')));
    end if;

    -- ------------------------------------------------------------ what the flow itself found (optional)
    if jsonb_typeof(p->'errors') = 'array' then
        select coalesce(jsonb_agg(x._err order by x._ord), '[]'::jsonb)
        into v_more
        from (
            select
                 t.ord                                                       _ord
                ,jsonb_build_object(
                     'sheet',   left(coalesce(t.e->>'sheet', 'Revision'), 31)
                    ,'cell',    left(t.e->>'cell', 20)
                    ,'problem', left(t.e->>'problem', 300))                  _err
            from jsonb_array_elements(p->'errors') with ordinality t(e, ord)
            where 1=1
                and nullif(btrim(t.e->>'problem'), '') is not null
            order by t.ord
            limit c_max_errors
        ) x;
        v_errors := v_errors || v_more;
    end if;

    -- ------------------------------------------------------------ lines
    if jsonb_typeof(v_lines) is distinct from 'array' then
        v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', null, 'problem',
            'The Count table could not be read.');
    elsif jsonb_array_length(v_lines) > c_max_lines then
        v_line_count := jsonb_array_length(v_lines);
        v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', null, 'problem',
            format('The Count table has %s rows; the limit is %s.', v_line_count, c_max_lines));
    else
        with f as (
            select * from fn_parse_revision_lines(v_lines)
        )
        , e as (
            select f.line_no _line_no, 1 _col, c_col_sku || f.row_label _cell
                ,'SKU is empty.' _problem
            from f where f.sku = ''
            union all
            select f.line_no, 1, c_col_sku || f.row_label
                ,format('SKU "%s" is not known.', left(f.sku, 30))
            from f where f.sku <> '' and not f.is_known
            union all
            select f.line_no, 2, c_col_sku || f.row_label
                ,format('SKU %s is listed more than once (first in row %s).', left(f.sku, 30), coalesce(f.first_row, '?'))
            from f where f.sku <> '' and f.sku_seq > 1
            union all
            select f.line_no, 3, c_col_counted || f.row_label
                ,format('Counted qty must be a whole number, 0 or more. Found "%s".', left(f.counted_txt, 30))
            from f where f.counted_txt is not null and f.counted_txt !~ '^[0-9]{1,7}$'
            union all
            select f.line_no, 4, c_col_damaged || f.row_label
                ,format('Damaged qty must be a whole number, 0 or more. Found "%s".', left(f.damaged_txt, 30))
            from f where f.damaged_txt is not null and f.damaged_txt !~ '^[0-9]{1,7}$'
        )
        , n as (
            select
                 (select count(*)::int from f)                                         _lines
                ,(select count(*)::int from f where f.counted_txt is not null)         _counted
                ,(select count(*)::int from e)                                         _errors
        )
        select
             n._lines
            ,n._counted
            ,n._errors
            ,(
                select coalesce(jsonb_agg(
                    jsonb_build_object(
                         'sheet', 'Revision'
                        ,'cell', x._cell
                        ,'problem', case when x._cell is null
                                         then format('Line %s of the Count table: %s', x._line_no, x._problem)
                                         else x._problem end)
                    order by x._line_no, x._col), '[]'::jsonb)
                from (select * from e order by e._line_no, e._col limit c_max_errors) x
             )
        into v_line_count, v_counted, v_error_count, v_more
        from n;

        v_errors := v_errors || v_more;
        if v_error_count > c_max_errors then
            v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', null, 'problem',
                format('… and %s more problems in the Count table.', v_error_count - c_max_errors));
        end if;

        if v_error_count = 0 and v_counted = 0 then
            v_errors := v_errors || jsonb_build_object('sheet', 'Revision', 'cell', null, 'problem',
                'The Counted qty column is empty: nothing was counted.');
        end if;
    end if;

    -- ------------------------------------------------------------ rejected: keep the file's record and its errors
    if jsonb_array_length(v_errors) > 0 then
        -- Not this sender's office, or not the open month: the record is kept, attributed to no office x month, so a
        -- visitor cannot change what another office or a closed month shows. The errors still name both.
        if v_foreign then
            v_office := null;
            v_month  := null;
        end if;

        insert into submissions (office_id, month, file_name, sender, layout_version, status, errors, row_count)
        values (v_office, v_month, v_file, v_sender, v_layout, 'rejected', v_errors, v_line_count)
        returning submission_id into v_id;

        return jsonb_build_object('submission_id', v_id, 'status', 'rejected', 'errors', v_errors, 'summary', null);
    end if;

    -- ------------------------------------------------------------ accepted: supersede, replace the lines
    update submissions s
    set status = 'superseded'
    where 1=1
        and s.office_id = v_office
        and s.month     = v_month
        and s.status    = 'accepted';

    delete from revision_lines r
    where 1=1
        and r.office_id = v_office
        and r.month     = v_month;

    insert into submissions (office_id, month, file_name, sender, layout_version, status, row_count)
    values (v_office, v_month, v_file, v_sender, v_layout, 'accepted', v_line_count)
    returning submission_id into v_id;

    insert into revision_lines (submission_id, office_id, sku, month, counted_qty, damaged_qty, comment)
    select
         v_id
        ,v_office
        ,f.sku
        ,v_month
        ,f.counted_txt::int
        ,coalesce(f.damaged_txt::int, 0)
        ,f.comment
    from fn_parse_revision_lines(v_lines) f
    where 1=1
        and f.counted_txt is not null;

    get diagnostics v_stored = row_count;

    select jsonb_build_object(
         'lines',                v_stored
        ,'match',                count(*) filter (where g.status = 'match')
        ,'shortage',             count(*) filter (where g.status = 'shortage')
        ,'surplus',              count(*) filter (where g.status = 'surplus')
        ,'not_counted',          count(*) filter (where g.status = 'not_counted')
        ,'not_in_crm',           count(*) filter (where g.status = 'not_in_crm')
        ,'shortage_value_cents', coalesce(-sum(g.diff_value_cents) filter (where g.status = 'shortage'), 0)
        ,'surplus_value_cents',  coalesce(sum(g.diff_value_cents) filter (where g.status = 'surplus'), 0)
        ,'top',                  coalesce((
            select jsonb_agg(to_jsonb(t) order by abs(t.diff_value_cents) desc, t.sku)
            from (
                select g2.sku, g2.product_name, g2.unit, g2.book_qty, g2.counted_qty, g2.diff_qty
                     , g2.diff_value_cents, g2.status
                from registry g2
                where 1=1
                    and g2.office_id = v_office
                    and g2.month     = v_month
                    and g2.status in ('shortage', 'surplus', 'not_in_crm')
                    and g2.diff_value_cents <> 0
                order by abs(g2.diff_value_cents) desc, g2.sku
                limit 5
            ) t), '[]'::jsonb)
    )
    into v_summary
    from registry g
    where 1=1
        and g.office_id = v_office
        and g.month     = v_month;

    return jsonb_build_object('submission_id', v_id, 'status', 'accepted', 'errors', '[]'::jsonb, 'summary', v_summary);
end;
$$;

-- ---------------------------------------------------------------- one month of the registry

-- The registry view's columns, in its order. p_office_id null = every office (the master Excel);
-- given = that office's lines (its reply).
create function fn_month_registry(p_month date, p_office_id text default null)
returns setof registry
language sql stable security definer
set search_path = office_cost_demo, pg_temp
as $$
    select
         g.month, g.office_id, g.office_name, g.city, g.sku, g.product_name, g.category, g.unit, g.unit_cost_cents
        ,g.book_qty, g.counted_qty, g.damaged_qty, g.diff_qty, g.diff_value_cents, g.status
    from registry g
    where 1=1
        and g.month = p_month - (extract(day from p_month)::int - 1)
        and (p_office_id is null or g.office_id = upper(btrim(p_office_id)))
    order by g.office_id, g.sku;
$$;

-- ---------------------------------------------------------------- who has sent

-- One row per office, all 12 always.
--   sent      an accepted file, and the office's first good file (accepted, or accepted then superseded) came in time;
--             in the open month an accepted file is always `sent` (the open month has no deadline yet)
--   late      a closed month only: an accepted file, but the first good one came after the deadline, the end of the
--             5th day of the following month, UTC
--   rejected  files came, none was accepted
--   missing   no file
-- Only files attributed to the office x month count: a stranger's file or one for a month that is not open is stored
-- with office_id and month null (fn_ingest_revision) and is in no office's row.
-- last_received_at = the latest file of any status; submission_id = the accepted file, when there is one.
create function fn_month_status(p_month date)
returns table (
     office_id          text
    ,office_name        text
    ,status             text
    ,last_received_at   timestamptz
    ,files              integer
    ,submission_id      bigint
)
language sql stable security definer
set search_path = office_cost_demo, pg_temp
as $$
    with m as (
        select
             p_month - (extract(day from p_month)::int - 1)  _month
            ,fn_open_month()                                 _open
    )
    , f as (
        select
             s.office_id                                                                  _office_id
            ,count(*)::int                                                                _files
            ,max(s.received_at)                                                           _last_at
            ,min(s.received_at) filter (where s.status in ('accepted', 'superseded'))     _first_good_at
            ,max(s.submission_id) filter (where s.status = 'accepted')                    _accepted_id
        from submissions s
        join m on m._month = s.month
        where 1=1
            and s.office_id is not null
        group by s.office_id
    )
    select
         o.office_id
        ,o.office_name
        ,case
            when f._files is null       then 'missing'
            when f._accepted_id is null then 'rejected'
            when m._month = m._open     then 'sent'
            when f._first_good_at < ((m._month + interval '1 month' + interval '5 days') at time zone 'UTC') then 'sent'
            else 'late'
         end
        ,f._last_at
        ,coalesce(f._files, 0)
        ,f._accepted_id
    from offices o
    cross join m
    left join f on f._office_id = o.office_id
    order by o.office_id;
$$;

-- ---------------------------------------------------------------- the files of a month

-- Every file whose month is p_month, oldest first. `sender` is shown in full only when it is the office's own
-- manager; anyone else (a try-it visitor) is masked to 'j***@example.org', because the master Excel built from this
-- may be emailed to another visitor. Files whose month could not be read belong to no month and are not listed; nor
-- are a stranger's file for an office or a file for a month that is not open (stored with month null, 005).
create function fn_month_submissions(p_month date)
returns table (
     submission_id   bigint
    ,office_id       text
    ,file_name       text
    ,sender          text
    ,received_at     timestamptz
    ,layout_version  text
    ,status          text
    ,errors          jsonb
    ,row_count       integer
)
language sql stable security definer
set search_path = office_cost_demo, pg_temp
as $$
    select
         s.submission_id
        ,s.office_id
        ,s.file_name
        ,case
            when lower(s.sender) = lower(o.manager_email) then s.sender
            else left(s.sender, 1) || '***' || coalesce(substring(s.sender from '@.*$'), '')
         end
        ,s.received_at
        ,s.layout_version
        ,s.status
        ,s.errors
        ,s.row_count
    from submissions s
    left join offices o on o.office_id = s.office_id
    where 1=1
        and s.month = p_month - (extract(day from p_month)::int - 1)
    order by s.received_at, s.submission_id;
$$;

-- ---------------------------------------------------------------- clear the try-it: the owner's reset, the daily purge

-- Deletes what the flow wrote and was received at least p_older_than ago (default: all of it), and returns the number
-- of files removed; their lines go with them (on delete cascade), and so does the sender address.
-- "What the flow wrote" = every file of the open month (Nov 2026: the load leaves it empty), plus every file received
-- after the open month ended (a try-it file rejected for a wrong or unreadable month). The loaded history is never
-- touched, PROVIDED no loaded file has received_at on or after the first day after the open month (2026-12-01 UTC).
-- Security invoker, granted to nobody: run it as postgres (SQL editor or MCP):  select office_cost_demo.fn_reset_tryit();
create function fn_reset_tryit(p_older_than interval default interval '0')
returns integer
language sql volatile security invoker
set search_path = office_cost_demo, pg_temp
as $$
    with m as (
        select fn_open_month() _month
    )
    , d as (
        delete from submissions s
        using m
        where 1=1
            and s.received_at <= now() - p_older_than
            and (
                s.month = m._month
                or s.received_at >= ((m._month + interval '1 month') at time zone 'UTC')
            )
        returning 1
    )
    select count(*)::int from d;
$$;

-- The retention rule, for the flow's daily call: the same delete, for files received more than 30 days ago. No
-- argument on purpose: the n8n login cannot shorten the period. An accepted try-it file that ages out takes its lines
-- with it, so its office x month reads `missing` again. To change the period, change the literal and re-run this file.
create function fn_purge_tryit()
returns integer
language sql volatile security definer
set search_path = office_cost_demo, pg_temp
as $$
    select fn_reset_tryit(interval '30 days');
$$;

-- ---------------------------------------------------------------- grants

-- Postgres grants EXECUTE on every new function to PUBLIC; take it away, then name the one role and its six functions.
revoke execute on all functions in schema office_cost_demo from public, anon, authenticated;

grant execute on function fn_open_month()                to office_cost_n8n;
grant execute on function fn_ingest_revision(jsonb)      to office_cost_n8n;
grant execute on function fn_month_registry(date, text)  to office_cost_n8n;
grant execute on function fn_month_status(date)          to office_cost_n8n;
grant execute on function fn_month_submissions(date)     to office_cost_n8n;
grant execute on function fn_purge_tryit()               to office_cost_n8n;
-- Not granted, on purpose: fn_parse_revision_lines (internal), fn_reset_tryit (the owner's).

-- ---------------------------------------------------------------------------
-- Acceptance — after the load, one block per MCP call. Each block rolls back: nothing is left behind.
-- ---------------------------------------------------------------------------
-- A. Functions are not PUBLIC's (expected: 0 rows), and only the six are office_cost_n8n's (expected: 6 rows):
--      select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
--        and has_function_privilege('public', p.oid, 'execute');
--      select p.proname from pg_proc p where p.pronamespace = 'office_cost_demo'::regnamespace
--        and has_function_privilege('office_cost_n8n', p.oid, 'execute') order by 1;
--    The reader, the loader and n8n are refused where they hold no grant (expected: 42501 each):
--      begin; set local role office_cost_reader; select office_cost_demo.fn_open_month();   rollback;
--      begin; set local role office_cost_loader; select office_cost_demo.fn_open_month();   rollback;
--      begin; set local role office_cost_n8n;    select office_cost_demo.fn_reset_tryit();  rollback;
-- B. The open month (expected: 2026-11-01), as n8n:
--      begin; set local role office_cost_n8n; select office_cost_demo.fn_open_month(); rollback;
-- C. An accepted try-it file, as n8n (expected: status accepted, summary.lines 2, the two SKUs in `top` if they differ
--    from the book; take two SKUs OF03 stocks in Nov 2026):
--      begin; set local role office_cost_n8n;
--      select office_cost_demo.fn_ingest_revision('{"office_id":"OF03","month":"2026-11-30","file_name":"t.xlsx",
--        "sender":"visitor@example.org","layout_version":"v1","lines":[
--        {"sku":"SKU-00001","counted_qty":1,"damaged_qty":0,"row":8},{"sku":"SKU-00002","counted_qty":2,"row":9}]}'::jsonb);
--      rollback;
-- D. Rejections, as n8n, each naming its cell (run inside one begin … rollback):
--      text in a count      "counted_qty":"ten","row":14           → cell E14
--      a negative count     "damaged_qty":-1,"row":15              → cell F15
--      an unknown SKU       "sku":"SKU-99999","row":16             → cell A16
--      the same SKU twice                                          → cell A<second row>
--      last month's file    "month":"2026-10-31"                   → "Month 2026-10 is not open…"; office_id and
--                                                                    month stored null, Oct 2026 still lists 13 files
--      a wrong office code  "office_id":"OF99"                     → office_id stored null
--      a stranger           "office_id":"OF05", sender not OF05's  → "not the registered sender"; office_id and month
--                                                                    stored null, OF05 still `missing` in Nov 2026
--      a wrong layout       "layout_version":"v0"                  → the layout error
-- E. Twice the same file (expected: two calls accepted, then ONE accepted + ONE superseded row for OF03 × Nov 2026 and
--    the line count of one file) — as postgres, inside begin … rollback:
--      select status, count(*) from office_cost_demo.submissions where office_id = 'OF03' and month = date '2026-11-01' group by 1;
--      select count(*) from office_cost_demo.revision_lines where office_id = 'OF03' and month = date '2026-11-01';
-- F. The guard: the same sender six times inside one begin … rollback → the sixth returns submission_id null and
--    "Too many files from this address", and submissions holds five rows from it, not six.
-- G. fn_month_status(date '2026-10-01') → 12 rows; the late office reads `late` in the months the generator made it
--    late (if not, the 5-day deadline and the generator's dates disagree: fix one of them).
--    fn_month_registry(date '2026-10-01') row count = the Oct 2026 control total in data/office-cost/checks/.
-- H. fn_reset_tryit(), as postgres inside begin … rollback, after C was run for real: returns the number of try-it
--    files, and `select count(*) from office_cost_demo.submissions` is back to the loaded count.
--    fn_purge_tryit(), as n8n inside begin … rollback, right after a try-it file: returns 0 (nothing is 30 days old)
--    and the file is still there; the loaded count never changes.
-- I. MCP get_advisors(security) → zero lints.
