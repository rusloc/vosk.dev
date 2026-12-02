"use client";

import { useEffect, useRef, useState } from "react";
import { ga } from "@/lib/analytics";
import cta from "@/components/cta-button.module.css";
import s from "./contact.module.css";

/**
 * The aside's email row (spec §5): the address as a mailto link and a Copy button. Copy uses the Clipboard API; on
 * success the label turns to a check and "Copied" for 1.5 s, the button pops and a glare crosses it once (owner, 12-02,
 * round 4; the label swap alone under reduced motion). Both labels sit in one grid cell, so the button keeps its width.
 * Where the API is missing or refused, it selects the address so the visitor can copy it by hand.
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
    const t = setTimeout(() => setCopied(false), 1500);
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
        className={`${cta.cta} ${cta.outline} ${s.copy} ${copied ? s.copied : ""}`}
        {...ga("email_copy", undefined, "contact")}
      >
        <span className={s.copyLabels}>
          <span aria-hidden={copied || undefined}>{copyLabel}</span>
          <span aria-hidden={!copied || undefined} className={s.copiedLabel}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              aria-hidden="true"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
            {copiedLabel}
          </span>
        </span>
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
    </div>
  );
}
