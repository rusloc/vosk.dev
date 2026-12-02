"use client";

import { useEffect, type ReactNode } from "react";
import { Modal, ModalTrigger } from "@/components/dialog/modal";
import { ContactChatLink } from "@/components/livechat/contact-chat-link";
import { trackEvent } from "@/components/analytics";
import cta from "@/components/cta-button.module.css";
import { ga } from "@/lib/analytics";
import s from "./experience.module.css";

/** The pop-up's id and hash (kept as `#experience` through the 12-02 rename, so shared links still open it). The section
 * hash opens it too, scrolled to that section (spec §7); the clients' one went with the pop-up's client list (12-02). */
const ID = "experience";
const SECTIONS = ["experience-certifications"] as const;
type Section = (typeof SECTIONS)[number];

const isSection = (h: string): h is Section =>
  (SECTIONS as readonly string[]).includes(h);

/** Runs after the dialog is shown (the Modal opens in the same task, or a tick after load). */
function scrollToSection(section: Section) {
  requestAnimationFrame(() =>
    document.getElementById(section)?.scrollIntoView({ block: "start" }),
  );
}

/**
 * "Let's work together" (spec §7; was "Experience & how I work" until 12-02): the site's Modal (`components/dialog/modal.tsx`), warm, 960px, its body rendered
 * on the server and passed in as children. The Modal syncs `#experience`; the section hashes are this file's: on arrival
 * they open it (via `alsoOpenOn`) and scroll to the section, and closing drops them from the URL.
 */
export function ExperienceDialog({
  contactHref,
  children,
}: {
  contactHref: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash === ID || isSection(hash)) {
      // A shared link opened it: no click for GTM to see.
      trackEvent("modal_open", { content_id: ID, content_type: "url" });
      // after the Modal's own deferred open
      if (isSection(hash)) setTimeout(() => scrollToSection(hash), 0);
    }
    const dialog = document.getElementById(ID);
    const onClose = () => {
      if (isSection(window.location.hash.slice(1)))
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
    };
    dialog?.addEventListener("close", onClose);
    return () => dialog?.removeEventListener("close", onClose);
  }, []);

  return (
    <Modal
      id={ID}
      title="Let's work together"
      maxWidth={960}
      tone="warm"
      alsoOpenOn={{ hashes: SECTIONS.map((h) => `#${h}`) }}
      footer={
        <div className={s.footer}>
          <span>The first consultation is free.</span>
          <ContactChatLink
            href={contactHref}
            from="about"
            className={`${cta.cta} ${cta.flare} ${s.contact}`}
            {...ga("contact_click", undefined, "about_modal")}
          >
            Contact now
          </ContactChatLink>
        </div>
      }
    >
      {children}
    </Modal>
  );
}

/** A button that opens the pop-up, at a section when `section` is set (the "+N more" cells). */
export function ExperienceOpen({
  section,
  className,
  children,
}: {
  section?: Section;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ModalTrigger
      target={ID}
      className={className}
      {...ga("modal_open", ID, section ?? "hero")}
      onClick={() => {
        if (section) scrollToSection(section);
      }}
    >
      {children}
    </ModalTrigger>
  );
}
