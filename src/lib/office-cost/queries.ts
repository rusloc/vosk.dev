import type { Sql } from "postgres";
import { MAX_LINES, type MonthDoc, type MonthsDoc } from "./schema";
import {
  buildMonth,
  monthRange,
  type FileRow,
  type GroupRow,
  type LineRow,
  type OfficeRow,
} from "./shape";

/**
 * What the Office cost report reads from Supabase schema `office_cost_demo`, as role `office_cost_reader`
 * (data/office-cost/sql/002-roles.sql): SELECT on the four data tables and the `registry` view, and on `submissions`
 * without its `sender` column, so every query here names its columns. The reader may NOT execute the `fn_*` functions
 * of 003 (they are the n8n flow's), so the office status rule is restated in shape.ts (`officeStatus`).
 * The role's search_path is the schema; a month is always matched as its first day. A file `fn_ingest_revision` would
 * not attribute (a stranger's to an office, or one for a month that is not open) is stored with month null, so
 * `where month = …` leaves it out, as `fn_month_status` and `fn_month_submissions` do.
 */

/** "YYYY-MM" of the first and the last CRM month; the last one is the month the offices are sending now. */
async function crmSpan(sql: Sql): Promise<{ first: string; last: string }> {
  const rows = await sql<{ first: string | null; last: string | null }[]>`
    select to_char(min(month), 'YYYY-MM') as first, to_char(max(month), 'YYYY-MM') as last
    from crm_stock`;
  const span = rows[0];
  if (!span?.first || !span.last) throw new Error("crm_stock: not loaded");
  return { first: span.first, last: span.last };
}

export async function readMonths(sql: Sql): Promise<MonthsDoc> {
  const { first, last } = await crmSpan(sql);
  return { months: monthRange(first, last), open: last };
}

/** One month of the revision; null when the CRM holds no such month. `month` is "YYYY-MM", checked by the caller. */
export async function readMonth(
  sql: Sql,
  month: string,
): Promise<MonthDoc | null> {
  const { first, last } = await crmSpan(sql);
  if (month < first || month > last) return null;

  const [offices, files, groups, lines] = await Promise.all([
    sql<OfficeRow[]>`
      select office_id, office_name, city from offices order by office_id`,
    sql<FileRow[]>`
      select
         submission_id::int as submission_id
        ,office_id
        ,file_name
        ,to_char(received_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as received_at
        ,status
        ,errors
        ,row_count
      from submissions
      where month = to_date(${month}, 'YYYY-MM')
      order by received_at, submission_id`,
    sql<GroupRow[]>`
      select
         office_id
        ,category
        ,status
        ,count(*)::int as n
        ,coalesce(sum(diff_value_cents), 0)::float8 as diff_cents
        ,coalesce(sum(damaged_qty), 0)::int as damaged_qty
        ,coalesce(sum(damaged_qty::bigint * unit_cost_cents), 0)::float8 as damaged_cents
      from registry
      where month = to_date(${month}, 'YYYY-MM')
      group by office_id, category, status`,
    sql<LineRow[]>`
      select
         office_id, sku, product_name, category, unit, unit_cost_cents
        ,book_qty, counted_qty, damaged_qty, diff_qty
        ,diff_value_cents::float8 as diff_cents
        ,status
      from registry
      where month = to_date(${month}, 'YYYY-MM')
        and status in ('shortage', 'surplus', 'not_in_crm')
      order by abs(diff_value_cents) desc, office_id, sku
      limit ${MAX_LINES}`,
  ]);

  return buildMonth(month, last, { offices, files, groups, lines });
}
