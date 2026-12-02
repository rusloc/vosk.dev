"use client";

import { useSyncExternalStore } from "react";
import { GoogleTagManager } from "@next/third-parties/google";
import { defaultLocale, localizedPath } from "@/lib/i18n/config";
import cta from "./cta-button.module.css";

const STORAGE_KEY = "vosk.consent";
type Consent = "granted" | "denied";

// Tiny external store over localStorage so consent survives reloads and stays
// in sync across tabs — read via useSyncExternalStore (no effect, no hydration
// mismatch: server/first paint use getServerSnapshot below).
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function readConsent(): Consent | null {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === "granted" || v === "denied" ? v : null;
}
function writeConsent(choice: Consent | null) {
  if (choice) localStorage.setItem(STORAGE_KEY, choice);
  else localStorage.removeItem(STORAGE_KEY);
  listeners.forEach((l) => l());
}

/** True while the visitor has not chosen, so the consent card may be on screen (the live chat launcher moves up). */
export function useConsentPending(): boolean {
  return useSyncExternalStore(subscribe, readConsent, () => null) === null;
}

/**
 * The privacy text's "Change cookie choice" (R-06): forgets the choice, so the consent card shows again. Analytics
 * already loaded in this tab stays until the next page load. In the `#privacy` pop-up it also closes the pop-up, which
 * would otherwise leave the card behind it, inert.
 */
export function ChangeConsentButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        writeConsent(null);
        e.currentTarget.closest("dialog")?.close();
      }}
      className={`${cta.cta} ${cta.outline}`}
    >
      {label}
    </button>
  );
}

/**
 * Send `generate_lead` to GA4 (contact-form success). The container is a Google
 * tag: it reads gtag-style commands (an `arguments` object) from `dataLayer` and
 * ignores plain `{ event }` objects (probed 2026-11-18). Safe no-op when GTM never
 * loaded (unset id or declined consent): the push sits in `dataLayer`, unsent.
 */
export function trackLead() {
  trackEvent("generate_lead");
}

/** A GA4 event that is not a click (clicks go through `data-ga`, `src/lib/analytics.ts`). */
export function trackEvent(name: string, params?: Record<string, string>) {
  gtag("event", name, params);
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function gtag(..._args: unknown[]) {
  const w = window as unknown as { dataLayer?: unknown[] };
  // eslint-disable-next-line prefer-rest-params
  (w.dataLayer ??= []).push(arguments);
}

/**
 * Consent-gated analytics. Renders nothing until the visitor accepts:
 * - no `gtmId` → no banner, no script (build-safe no-op before GA go-live);
 * - undecided → a compact bottom-left toast, at most 400 px wide, so it never covers a hero CTA (redesign specs,
 *   12-02); the live chat launcher measures it and lifts above it where they would meet (on a phone, where it spans
 *   the width, the closed launcher hides until the choice instead);
 * - accepted → inject GTM; declined → stay dark.
 */
export function Analytics({ gtmId }: { gtmId?: string }) {
  const consent = useSyncExternalStore(subscribe, readConsent, () => null);

  if (!gtmId) return null;
  if (consent === "granted") return <GoogleTagManager gtmId={gtmId} />;
  if (consent === "denied") return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      className="border-border bg-background fixed bottom-4 left-4 z-[70] w-[calc(100%-2rem)] max-w-[400px] rounded-lg border p-3 text-xs shadow-lg sm:flex sm:items-center sm:gap-3"
    >
      <p className="text-muted-foreground">
        I use analytics cookies to see what&apos;s useful and improve the site.{" "}
        <a
          href={localizedPath(defaultLocale, "/privacy")}
          className="text-primary underline"
        >
          Privacy
        </a>
      </p>
      <div className="mt-2 flex justify-end gap-2 sm:mt-0 sm:shrink-0">
        <button
          type="button"
          onClick={() => writeConsent("denied")}
          className="text-muted-foreground hover:text-foreground cursor-pointer rounded-md px-2 py-1"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => writeConsent("granted")}
          className={`${cta.cta} ${cta.accent} ${cta.small}`}
        >
          Accept
        </button>
      </div>
    </div>
  );
}
