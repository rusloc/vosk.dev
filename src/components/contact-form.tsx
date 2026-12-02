/**
 * The nav's "Message" pop-up (`send-message-button.tsx`) renders the contact form by this name and path: it is the
 * /contact form (`components/contact/contact-form.tsx`), without the case-study chip and the page's `contact_view`.
 * The pop-up opens on any page, so it brings the shared page tokens and the form's root class with it. Its `locale`
 * and `dict` props are accepted and unused: the site is English-only and the form's copy is `lib/contact.ts`.
 */
"use client";

import "@/app/page-tokens.css";
import type { ReactElement } from "react";
import { interFontVariable } from "@/components/inter-font";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { ContactForm as Form } from "./contact/contact-form";
import s from "./contact/contact.module.css";

export const ContactForm: (props: {
  locale?: Locale;
  dict?: Dictionary;
}) => ReactElement = () => (
  <div className={`${interFontVariable} ${s.root}`}>
    <Form />
  </div>
);
