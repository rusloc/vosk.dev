/**
 * The Supplier Inbox Copilot showcase (/work/supplier-inbox) is hidden until the owner says go: listed, built and in
 * the sitemap only while SUPPLIER_INBOX_ENABLED is "1" at build (lib/work.ts filters on it, so the list page,
 * generateStaticParams, the sitemap and the 404 path follow). Unset in production, the push ships nothing visible.
 * Server-side in effect: lib/work.ts is the only reader, and it is server-only.
 */
export function isSupplierInboxEnabled(): boolean {
  return process.env.SUPPLIER_INBOX_ENABLED === "1";
}

/**
 * SLOT (owner, 12-04): the pre-recorded YouTube walkthrough of the demo. Null until the owner gives the link; while it
 * is null nothing is drawn. Set, the pop-up's header shows a "Watch the walkthrough" link (a constant like
 * `siteConfig.social.youtube`, not an env var: a public URL).
 */
export const SUPPLIER_INBOX_VIDEO_URL: string | null = null;
