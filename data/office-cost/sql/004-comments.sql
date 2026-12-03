-- office_cost_demo comments on objects. Run after 001–003. Applied by `postgres` via MCP execute_sql. Idempotent.

set search_path = office_cost_demo;

comment on schema office_cost_demo is
    'Synthetic month-end stock revision of a fictional company (12 offices x 1,000 SKUs x 24 months): the CRM book stock, the counts the offices email in, and the registry that reconciles them. For the Office cost showcase on vosk.dev. Read by office_cost_reader (the site), written through fn_* by office_cost_n8n (the n8n flow), loaded by office_cost_loader.';

comment on table offices is
    'The 12 offices (OF01…OF12), one warehouse each. manager_email (lower case, example.com) is the only address a file for that office is taken from, except the public try-it office OF03.';
comment on table products is
    'The 1,000 SKUs. unit_cost_cents is integer cents and values every difference in the registry.';
comment on table crm_stock is
    'CRM book stock, office x SKU x month. month = first day of the month. book_qty = opening + received - sold + transfer in - transfer out - written off (checked). An office stocks about 70–90 % of the SKUs.';
comment on table submissions is
    'One emailed revision file. accepted = the file whose counts are in revision_lines (at most one per office x month); superseded = an earlier accepted file replaced by a later one; rejected = refused, with errors [{sheet, cell, problem}]. office_id / month are null only on a rejected file: where they could not be read, or both on a file from a stranger to that office or for a month that is not open (kept for the audit trail, attributed to no office x month). sender of a try-it file is a visitor''s address: the site''s reader has no grant on that column.';
comment on column submissions.row_count is
    'Lines in the file''s Count table (empty rows left out). The lines actually stored are those with a count.';
comment on column submissions.errors is
    'JSON array of {sheet, cell, problem}; [] unless rejected. At most 50 entries plus one "and N more" line.';
comment on table revision_lines is
    'The counts of the accepted file of an office x month; replaced whole when a later file is accepted. A line with no count is not stored (the registry shows it as not_counted). No FK to crm_stock: a counted SKU the CRM does not list is the finding not_in_crm.';
comment on view registry is
    'Office x SKU x month reconciliation, for the office x months that have an accepted file. diff_qty = counted - book; diff_value_cents = diff_qty x unit_cost_cents (negative = shortage). status: match / shortage / surplus / not_counted (CRM row, no count: counted, damaged and diff are null) / not_in_crm (counted SKU with no CRM row: book_qty 0). security_invoker.';

comment on function fn_open_month() is
    'The month the offices are sending now: the latest month in crm_stock (Nov 2026 in the demo load).';
comment on function fn_ingest_revision(jsonb) is
    'Checks one emailed revision file and stores it accepted (superseding the earlier accepted file of that office x month and replacing its lines) or rejected with errors naming sheet and cell. Sender must be the office''s manager_email; office OF03 (public try-it) takes any sender. A rejected file from a stranger to the office or for a month that is not open is stored with office_id and month null. Guard: 5 files per sender and 200 in all per 24 hours, over which nothing is written. Payload and result: the header of 003-functions.sql.';
comment on function fn_parse_revision_lines(jsonb) is
    'Internal helper of fn_ingest_revision: the non-empty lines of a payload, values as text. Granted to nobody.';
comment on function fn_month_registry(date, text) is
    'The registry view''s rows for one month (any day of it), all offices or one. For the master Excel and an office''s reply.';
comment on function fn_month_status(date) is
    'Per office for one month: sent / late (a closed month only: first good file after the 5th day of the following month, UTC; in the open month an accepted file is sent) / rejected / missing, the latest file''s time, the number of files, the accepted submission_id. Files stored with office_id null count for no office.';
comment on function fn_month_submissions(date) is
    'Every file of one month with its status and errors (files stored with month null are in no month). A sender who is not the office''s manager is masked.';
comment on function fn_reset_tryit(interval) is
    'OWNER ONLY (run as postgres): deletes every file of the open month and every file received after it ended, with their lines, when received at least p_older_than ago (default: all); returns the number of files removed. Granted to nobody.';
comment on function fn_purge_tryit() is
    'Retention: deletes the try-it files (and their lines and sender addresses) received more than 30 days ago; returns the number of files removed. The n8n flow calls it once a day (no pg_cron on this project).';
