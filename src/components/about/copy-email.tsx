"use client";

import { useEffect, useState, type ComponentProps } from "react";
import s from "./about.module.css";

const SHOW_MS = 2000;

/**
 * The /about email under Contact now (owner, 12-02, round 3): a click copies the address and a small "Copied" pill
 * fades out over 2 s (shown, then hidden, under reduced motion). Without JS, or when the clipboard is refused, it is a
 * plain `mailto:` link. The pill sits in a polite live region, so a screen reader hears "Copied".
 */
export function CopyEmail({
  email,
  ...rest
}: { email: string } & Omit<ComponentProps<"a">, "href" | "onClick">) {
  // Each copy bumps the key, so a second click restarts the fade.
  const [copied, setCopied] = useState(0);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!shown) return;
    const t = window.setTimeout(() => setShown(false), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [shown, copied]);

  return (
    <span className={s.emailWrap}>
      <a
        {...rest}
        href={`mailto:${email}`}
        className={s.email}
        title="Copy the address"
        onClick={(e) => {
          if (!navigator.clipboard) return; // the mailto link opens the mail app
          e.preventDefault();
          navigator.clipboard.writeText(email).then(
            () => {
              setCopied((n) => n + 1);
              setShown(true);
            },
            () => {
              window.location.href = `mailto:${email}`;
            },
          );
        }}
      >
        {email}
      </a>
      <span role="status" className={s.copiedSlot}>
        {shown ? (
          <span key={copied} className={s.copied}>
            Copied
          </span>
        ) : null}
      </span>
    </span>
  );
}
