"use client";

import { PrivacyBody } from "./privacy-body";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";

/**
 * The `#privacy` pop-up's body, in a chunk of its own: `privacy-popup.tsx` imports it lazily on the first open, so the
 * privacy text is not in every page's HTML.
 */
export default function PrivacyContent({ locale }: { locale: Locale }) {
  const t = getDictionary(locale).privacy;
  return (
    <div className="px-7 pt-2 pb-8">
      <p className="text-muted-foreground max-w-prose">{t.lede}</p>
      <PrivacyBody t={t} />
    </div>
  );
}
