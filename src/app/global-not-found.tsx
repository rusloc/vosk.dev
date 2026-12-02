import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import "./globals.css";
import { fontVariables } from "@/lib/fonts";
import { Container } from "@/components/container";
import cta from "@/components/cta-button.module.css";
import {
  defaultLocale,
  isLocale,
  localizedPath,
  LOCALE_HEADER,
} from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/**
 * The only 404 surface this app reaches.
 *
 * `[locale]/layout.tsx` sets `dynamicParams = false`, so an unmatched param 404s
 * at the routing layer before any segment mounts — a segment-level
 * `not-found.tsx` never renders. Reading a dynamic API in one is worse than
 * useless: it taints the whole `[locale]` loader tree and drops every page out
 * of static generation.
 *
 * This file compiles into the separate `/_not-found` entry, so `headers()` here
 * makes only that route dynamic. Bypassing the layout means supplying our own
 * `<html>`/`<body>`, styles and fonts. It takes no props — the locale comes from
 * the header the proxy stamps on every forwarded request.
 */
async function resolveLocale() {
  const value = (await headers()).get(LOCALE_HEADER) ?? "";
  return isLocale(value) ? value : defaultLocale;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = getDictionary(await resolveLocale()).notFound;
  // No `robots` here: Next emits `<meta name="robots" content="noindex">` on the
  // not-found route itself, and setting it again just duplicates the tag.
  return { title: t.title };
}

export default async function GlobalNotFound() {
  const locale = await resolveLocale();
  const t = getDictionary(locale).notFound;

  return (
    <html lang={locale} className={`${fontVariables} h-full`}>
      <body className="bg-background text-foreground flex min-h-full flex-col font-sans antialiased">
        <Container className="py-32 text-center">
          <p className="text-primary text-sm font-medium">{t.code}</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            {t.title}
          </h1>
          <p className="text-muted-foreground mt-4">{t.body}</p>
          {/* The site's white button, no border (owner, 12-02, third round). */}
          <Link
            href={localizedPath(locale, "/")}
            className={`${cta.cta} ${cta.outline} mt-8`}
          >
            {t.back}
          </Link>
        </Container>
      </body>
    </html>
  );
}
