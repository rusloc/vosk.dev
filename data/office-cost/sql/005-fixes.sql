-- office_cost_demo 005 — two fixes found by the QA pass after the load (2026-12-03). Run after 001–004, as `postgres`
-- (the Supabase SQL editor). Idempotent and safe on the loaded data: no table is dropped or rewritten, the loaded
-- history is not touched, and the function signatures, owners, SECURITY DEFINER and search_path stay as in 003. A fresh
-- apply of 001–004 already holds the same change (003 and 004 carry it); running 005 after them changes nothing.
--
-- 1. A visitor could change what another office or a closed month shows: a rejected file was stored under the office
--    and month it named. Now a rejected file from a stranger to that office (not its manager_email, not the try-it
--    office OF03), or for a month that is not the open month, is stored with office_id and month NULL: kept for the
--    audit trail (its errors still name the office and the month; the flood guard still counts it; the reset and the
--    30-day purge still delete it, by received_at), attributed to no office x month. fn_month_status, the site's Files
--    tab (`where month = …`) and fn_month_submissions no longer see it. The reply jsonb is unchanged. Below, any such
--    file the flow already wrote is detached the same way.
-- 2. After 2026-12-05 every try-it file read `late`: the deadline is the 5th day after the month, and the demo's open
--    month never moves. Now only a closed month is judged late; in the open month an accepted file is `sent`.
--    (Mirrored in src/lib/office-cost/shape.ts, officeStatus.)
--
-- Afterwards: 003's acceptance A (EXECUTE: six for office_cost_n8n, none for PUBLIC / anon / the reader / the loader),
-- the proofs under "Apply 005" in README.md, and MCP get_advisors(security) (zero lints).

set search_path = office_cost_demo;

-- ---------------------------------------------------------------- 1. ingest one file (003's body, with the change)

create or replace function fn_ingest_revision(p jsonb)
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

-- ---------------------------------------------------------------- 2. who has sent (003's body, with the change)

create or replace function fn_month_status(p_month date)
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

-- ---------------------------------------------------------------- grants, exactly as 003 leaves them

-- `create or replace` keeps a function's grants; re-issued anyway so the EXECUTE set is stated here too.
revoke execute on all functions in schema office_cost_demo from public, anon, authenticated;

grant execute on function fn_open_month()                to office_cost_n8n;
grant execute on function fn_ingest_revision(jsonb)      to office_cost_n8n;
grant execute on function fn_month_registry(date, text)  to office_cost_n8n;
grant execute on function fn_month_status(date)          to office_cost_n8n;
grant execute on function fn_month_submissions(date)     to office_cost_n8n;
grant execute on function fn_purge_tryit()               to office_cost_n8n;
-- Not granted, on purpose: fn_parse_revision_lines (internal), fn_reset_tryit (the owner's).

-- ---------------------------------------------------------------- the try-it files already written (none expected)

-- Only files received after the open month ended (= written by the flow, never the loaded history; 003's reset uses
-- the same line), rejected, and, as fn_ingest_revision now decides: for a readable month that is not the open month,
-- or from a stranger to an office other than OF03. Returns UPDATE 0 when there are none; a second run is always 0.
update submissions s
set office_id = null
  , month     = null
where 1=1
    and s.status      = 'rejected'
    and s.received_at >= ((fn_open_month() + interval '1 month') at time zone 'UTC')
    and (
        (s.month is not null and s.month <> fn_open_month())
        or (
            s.office_id is not null
            and s.office_id <> 'OF03'
            and lower(s.sender) <> (select lower(o.manager_email) from offices o where o.office_id = s.office_id)
        )
    );

-- ---------------------------------------------------------------- comments (004's text, with the change)

comment on table submissions is
    'One emailed revision file. accepted = the file whose counts are in revision_lines (at most one per office x month); superseded = an earlier accepted file replaced by a later one; rejected = refused, with errors [{sheet, cell, problem}]. office_id / month are null only on a rejected file: where they could not be read, or both on a file from a stranger to that office or for a month that is not open (kept for the audit trail, attributed to no office x month). sender of a try-it file is a visitor''s address: the site''s reader has no grant on that column.';

comment on function fn_ingest_revision(jsonb) is
    'Checks one emailed revision file and stores it accepted (superseding the earlier accepted file of that office x month and replacing its lines) or rejected with errors naming sheet and cell. Sender must be the office''s manager_email; office OF03 (public try-it) takes any sender. A rejected file from a stranger to the office or for a month that is not open is stored with office_id and month null. Guard: 5 files per sender and 200 in all per 24 hours, over which nothing is written. Payload and result: the header of 003-functions.sql.';

comment on function fn_month_status(date) is
    'Per office for one month: sent / late (a closed month only: first good file after the 5th day of the following month, UTC; in the open month an accepted file is sent) / rejected / missing, the latest file''s time, the number of files, the accepted submission_id. Files stored with office_id null count for no office.';

comment on function fn_month_submissions(date) is
    'Every file of one month with its status and errors (files stored with month null are in no month). A sender who is not the office''s manager is masked.';

reset search_path;
