import { z } from "zod";

/**
 * The Office cost report's contract between its server route (/api/office-cost/*) and its UI (docs/office-cost/README.md):
 * the list of months, and one month of the revision as a document. Client-safe and framework-free: the route builds
 * these shapes (queries.ts + shape.ts), the browser parses what it fetched with the same schemas.
 * Money is integer cents; a month is "YYYY-MM".
 */

/** A month as the route takes it in its path: "2026-10". */
export const monthParam = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/);

/** Whether the office's file for the month is in: the rule of `fn_month_status` (data/office-cost/sql/003-functions.sql). */
export const OFFICE_STATUSES = ["sent", "late", "rejected", "missing"] as const;
export type OfficeStatus = (typeof OFFICE_STATUSES)[number];

/** A registry line that differs from the book (`match` and `not_counted` lines are only counted, never listed). */
export const GAP_STATUSES = ["shortage", "surplus", "not_in_crm"] as const;
export type GapStatus = (typeof GAP_STATUSES)[number];

const cents = z.number().int();
const count = z.number().int().nonnegative();

export const monthsSchema = z
  .object({
    /** Every month the CRM holds, oldest first. */
    months: z.array(monthParam).min(1),
    /** The month the offices are sending now (the latest CRM month). */
    open: monthParam,
  })
  .strict();
export type MonthsDoc = z.infer<typeof monthsSchema>;

const officeSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    status: z.enum(OFFICE_STATUSES),
    /** Files received for the month, of any status. */
    files: count,
    lastReceivedAt: z.string().nullable(),
    /** Registry lines by status; all zero until the office has an accepted file. */
    lines: z
      .object({
        match: count,
        shortage: count,
        surplus: count,
        notCounted: count,
        notInCrm: count,
      })
      .strict(),
    /** The size of the shortages, positive. */
    shortageCents: cents.nonnegative(),
    surplusCents: cents.nonnegative(),
    /** Counted stock the CRM does not list for the office. */
    notInCrmCents: cents.nonnegative(),
    damagedQty: count,
    damagedCents: cents.nonnegative(),
  })
  .strict();
export type OfficeMonth = z.infer<typeof officeSchema>;

const lineSchema = z
  .object({
    officeId: z.string(),
    sku: z.string(),
    product: z.string(),
    category: z.string(),
    unit: z.string(),
    unitCostCents: cents,
    bookQty: z.number().int(),
    countedQty: z.number().int(),
    damagedQty: z.number().int(),
    /** counted − book */
    diffQty: z.number().int(),
    /** diffQty × unit cost, signed */
    diffCents: cents,
    status: z.enum(GAP_STATUSES),
  })
  .strict();
export type GapLine = z.infer<typeof lineSchema>;

const fileSchema = z
  .object({
    id: z.number().int(),
    officeId: z.string().nullable(),
    fileName: z.string(),
    receivedAt: z.string(),
    status: z.enum(["accepted", "rejected", "superseded"]),
    errors: z.array(
      z
        .object({
          sheet: z.string().nullable(),
          cell: z.string().nullable(),
          problem: z.string(),
        })
        .strict(),
    ),
    rowCount: count,
  })
  .strict();
export type RevisionFile = z.infer<typeof fileSchema>;

export const monthSchema = z
  .object({
    month: monthParam,
    open: z.boolean(),
    /** All offices, by code. */
    offices: z.array(officeSchema),
    /** Gap value by product category, largest shortage first. */
    categories: z.array(
      z
        .object({
          category: z.string(),
          shortageCents: cents.nonnegative(),
          surplusCents: cents.nonnegative(),
          lines: count,
        })
        .strict(),
    ),
    /** The lines that differ from the book, largest value first; at most MAX_LINES of `linesTotal`. */
    lines: z.array(lineSchema),
    linesTotal: count,
    /** Every file received for the month, oldest first. The sender never leaves the database. */
    files: z.array(fileSchema),
  })
  .strict();
export type MonthDoc = z.infer<typeof monthSchema>;

/** The most gap lines one month's document carries (a month of the loaded data has a few hundred). */
export const MAX_LINES = 2000;
