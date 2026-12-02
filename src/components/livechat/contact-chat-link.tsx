"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { FROM_PARAM } from "@/lib/lead-source";
import { LIVE_CHAT_OPEN_EVENT, isLiveChatOn } from "./open-event";

/**
 * A link to the contact page that opens the live chat instead while the chat is on (owner, 11-27). With the chat off
 * (its env unset), before hydration or without JS, it is a plain link to `href`. A modified click (new tab) keeps the
 * link.
 *
 * `from` (owner, 12-02): the page the visitor came from, a short slug ("pnl-suite", "about"). The fallback link carries
 * it as `?from=…`, and the contact form sends it with the message (`lib/lead-source.ts`). The live chat needs none: its
 * first message already names the page.
 *
 * Inside a modal `<dialog>` (the showcase pop-ups) the chat would open behind the dialog, so the dialog closes first.
 */
export function ContactChatLink({
  onClick,
  from,
  href,
  ...props
}: ComponentProps<typeof Link> & { from?: string }) {
  const target =
    from && typeof href === "string"
      ? `${href}${href.includes("?") ? "&" : "?"}${FROM_PARAM}=${encodeURIComponent(from)}`
      : href;
  return (
    <Link
      {...props}
      href={target}
      onClick={(e) => {
        onClick?.(e);
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey ||
          !isLiveChatOn()
        )
          return;
        e.preventDefault();
        e.currentTarget.closest("dialog")?.close();
        window.dispatchEvent(new Event(LIVE_CHAT_OPEN_EVENT));
      }}
    />
  );
}
