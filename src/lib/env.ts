import { z } from "zod";

/**
 * Validated environment. Fails the build loudly if a required var is malformed.
 *
 * NEXT_PUBLIC_* vars must be referenced statically (not via a dynamic key) so
 * Next.js can inline them into the client bundle at build time.
 */
const sheetUrl = z
  .url()
  .regex(/^https:\/\/docs\.google\.com\/spreadsheets\/[\w\-/?=&#.%]+$/);

const envSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  // Optional: when unset, analytics is a no-op (no consent banner, no GTM).
  NEXT_PUBLIC_GTM_ID: z.string().min(1).optional(),
  // Self-hosted Superset origin (e.g. https://bi.vosk.dev) — the iframe host, so it is
  // client-visible by necessity. Optional: when unset, Superset showcases are hidden
  // (lib/work.ts) rather than the build failing before the instance exists.
  // The SUPERSET_SVC_* credentials deliberately do NOT live here — this module is
  // reachable from client components, and anything in this schema risks being bundled.
  NEXT_PUBLIC_SUPERSET_DOMAIN: z.url().optional(),
  // Office cost, visitor counts (owner, 12-03): three PUBLIC Google Sheets values, no credential among them, read on the
  // server only (no NEXT_PUBLIC_ prefix, so the browser sees them as unset). All optional: without the template link and
  // the sheet id, /work/office-cost stays off the site (owner, 12-03 evening; lib/work.ts) and the tab is off.
  // The id of the sheet n8n fills, shared "anyone with the link can view" (lib/office-cost/visitor-sheet.ts).
  OFFICE_COST_VISITOR_SHEET_ID: z
    .string()
    .regex(/^[A-Za-z0-9_-]{20,80}$/)
    .optional(),
  // The links the page shows in its test steps (lib/work.ts).
  OFFICE_COST_TEMPLATE_SHEET_URL: sheetUrl.optional(),
  OFFICE_COST_SUMMARY_SHEET_URL: sheetUrl.optional(),
});

/** A blank value (a Vercel variable left empty) reads as unset, not as a malformed one. */
const set = (value: string | undefined) => value || undefined;

export const env = envSchema.parse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_GTM_ID: process.env.NEXT_PUBLIC_GTM_ID,
  NEXT_PUBLIC_SUPERSET_DOMAIN: process.env.NEXT_PUBLIC_SUPERSET_DOMAIN,
  OFFICE_COST_VISITOR_SHEET_ID: set(process.env.OFFICE_COST_VISITOR_SHEET_ID),
  OFFICE_COST_TEMPLATE_SHEET_URL: set(
    process.env.OFFICE_COST_TEMPLATE_SHEET_URL,
  ),
  OFFICE_COST_SUMMARY_SHEET_URL: set(process.env.OFFICE_COST_SUMMARY_SHEET_URL),
});
