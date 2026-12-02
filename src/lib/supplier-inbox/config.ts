/**
 * The Supplier Inbox Copilot showcase (/work/supplier-inbox) is hidden until the owner says go: listed, built and in
 * the sitemap only while SUPPLIER_INBOX_ENABLED is "1" at build (lib/work.ts filters on it, so the list page,
 * generateStaticParams, the sitemap and the 404 path follow). Unset in production, the push ships nothing visible.
 * Server-side in effect: lib/work.ts is the only reader, and it is server-only.
 */
export function isSupplierInboxEnabled(): boolean {
  return process.env.SUPPLIER_INBOX_ENABLED === "1";
}
