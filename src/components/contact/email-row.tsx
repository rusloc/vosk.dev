"use client";

import { useEffect, useRef, useState } from "react";
import { ga } from "@/lib/analytics";
import cta from "@/components/cta-button.module.css";
import s from "./contact.module.css";

/**
 * The aside's email row (spec §5): the address as a mailto link and a Copy button. Copy uses the Clipboard API and reads
 * "Copied" for 2 s; where the API is missing or refused, it selects the address so the visitor can copy it by hand.
 */
export function EmailRow({
  email,
  copyLabel,
  copiedLabel,
}: {
  email: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
    } catch {
      const el = link.current;
      const selection = window.getSelection();
      if (!el || !selection) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  return (
    <div className={s.way}>
      <a
        ref={link}
        href={`mailto:${email}`}
        className={s.wayName}
        {...ga("email_click", undefined, "contact")}
      >
        {email}
      </a>
      <button
        type="button"
        onClick={copy}
        className={`${cta.cta} ${cta.outline} ${s.copy}`}
        {...ga("email_copy", undefined, "contact")}
      >
        {copied ? copiedLabel : copyLabel}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
    </div>
  );
}
