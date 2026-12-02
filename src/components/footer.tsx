import Link from "next/link";
import { Container } from "@/components/container";
import { localizedPath, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import styles from "./footer.module.css";

/**
 * The site footer (owner, 12-02): one quiet row, "© VOSK {year}" · "Available" (green dot; the dot blinks and a glare
 * crosses the word each second, footer.module.css) · the Privacy link, in the row's muted colour like the © (owner, 12-02,
 * round 4), underlined on hover; on site pages it opens the `#privacy` pop-up (components/privacy/). The /about
 * hero carries the long "Available for new projects". Not on the /lp/* landing pages, which have a layout of their own.
 * The live chat launcher lifts above it (components/livechat/live-chat.tsx finds it as `body > footer`).
 */
export function SiteFooter({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const year = new Date().getFullYear();

  return (
    <footer className="border-border border-t">
      {/* One short row. The home page fits between nav and footer with no scroll (CLAUDE.md "Landing page"): check
          it at the usual sizes and a 360 px phone after any change here. */}
      <Container className="text-muted-foreground flex items-center justify-between gap-x-6 py-4 text-[13px]">
        <p>© VOSK {year}</p>
        <p className="flex items-center gap-2">
          <span aria-hidden="true" className={styles.dot} />
          <span className={styles.word}>{dict.footer.available}</span>
        </p>
        {/* The padding a negative margin takes back gives the link a 44 px tap target without a taller row. */}
        <Link
          href={localizedPath(locale, "/privacy")}
          className="-my-3 py-3 underline-offset-4 hover:underline"
        >
          {dict.footer.privacy}
        </Link>
      </Container>
    </footer>
  );
}
