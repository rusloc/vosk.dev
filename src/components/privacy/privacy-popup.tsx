"use client";

import { lazy, Suspense, useEffect } from "react";
import { Modal, WhenOpened, openModal } from "@/components/dialog/modal";
import { logicalPath, type Locale } from "@/lib/i18n/config";

const PrivacyContent = lazy(() => import("./privacy-content"));

const isPrivacy = (pathname: string) => logicalPath(pathname) === "/privacy";

/**
 * The privacy text as a pop-up on the site pages (owner, 12-02, round 4: "move Privacy into pop-up window"), mounted
 * once in the site layout. One delegated click listener turns every same-origin link to /privacy (any locale prefix:
 * the footer, the consent card, the contact form's note, anything later) into "open `#privacy`", so the components that
 * draw those links need no change. It listens in the capture phase on `window`, before React's root listener, and
 * prevents the default, which next/link honours. Without JS, or with a modifier key or a middle click, the links go to
 * the /privacy page, which stays: it is the fallback, and the /lp/* pages (no pop-up there) and the Ads account link
 * to it. The text loads on the first open (`privacy-content.tsx`), not with every page.
 */
export function PrivacyPopup({
  locale,
  title,
  closeLabel,
  loadingLabel,
}: {
  locale: Locale;
  title: string;
  closeLabel: string;
  loadingLabel: string;
}) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      const a =
        e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (
        !(a instanceof HTMLAnchorElement) ||
        (a.target && a.target !== "_self") ||
        a.hasAttribute("download")
      )
        return;
      const url = new URL(a.href);
      // on /privacy itself the text is the page: let the link be
      if (
        url.origin !== window.location.origin ||
        !isPrivacy(url.pathname) ||
        isPrivacy(window.location.pathname)
      )
        return;
      e.preventDefault();
      openModal("privacy", a);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  return (
    <Modal
      id="privacy"
      title={title}
      closeLabel={closeLabel}
      tone="warm"
      maxWidth={760}
    >
      <WhenOpened>
        <Suspense
          fallback={
            <p role="status" className="text-muted-foreground px-7 py-6">
              {loadingLabel}
            </p>
          }
        >
          <PrivacyContent locale={locale} />
        </Suspense>
      </WhenOpened>
    </Modal>
  );
}
