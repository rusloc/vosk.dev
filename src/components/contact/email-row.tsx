"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { trackEvent } from "@/components/analytics";
import { ga } from "@/lib/analytics";
import s from "./contact.module.css";

/** How long the "Copied" pill shows; the CSS fade runs over the same 3 s. */
const SHOW_MS = 3000;

/**
 * The aside's email row (spec §5; owner, 12-02, round 6): the address is the control. A click copies it and shows a
 * small black "Copied" pill next to it that fades out over 3 s (shown 3 s without the fade under reduced motion);
 * nothing shows before the click. It stays a `mailto:` link: without JS, with a modifier key, or when the Clipboard API
 * is missing or refused, it opens the mail app. `email_click` stays on the link (the GTM click contract); a copy also
 * sends `email_copy`, the old Copy button's event.
 */
export function EmailRow({
  email,
  copiedLabel,
}: {
  email: string;
  copiedLabel: string;
}) {
  // 0 = hidden; each copy bumps it, so a second click restarts the pill's fade.
  const [shown, setShown] = useState(0);
  const href = `mailto:${email}`;

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(0), SHOW_MS);
    return () => clearTimeout(t);
  }, [shown]);

  async function copy(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!navigator.clipboard?.writeText) return;
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(email);
      setShown((n) => n + 1);
      trackEvent("email_copy", { content_type: "contact" });
    } catch {
      window.location.href = href;
    }
  }

  return (
    <div className={`${s.way} ${s.wayStart}`}>
      <a
        href={href}
        onClick={copy}
        className={s.wayName}
        {...ga("email_click", undefined, "contact")}
      >
        {email}
        <span aria-hidden="true"> →</span>
      </a>
      {shown > 0 && (
        <span key={shown} aria-hidden="true" className={s.copiedPill}>
          {copiedLabel}
        </span>
      )}
      <span role="status" className="sr-only">
        {shown > 0 ? copiedLabel : ""}
      </span>
    </div>
  );
}
