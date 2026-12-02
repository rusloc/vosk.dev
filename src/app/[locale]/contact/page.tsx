import type { Metadata } from "next";
import "@/app/page-tokens.css";
import { ContactForm } from "@/components/contact/contact-form";
import { EmailRow } from "@/components/contact/email-row";
import s from "@/components/contact/contact.module.css";
import { interFontVariable } from "@/components/inter-font";
import { JsonLd } from "@/components/json-ld";
import { ga } from "@/lib/analytics";
import { contact, fill, withReplyTime } from "@/lib/contact";
import { contactShowcases } from "@/lib/contact-showcases";
import { buildMetadata } from "@/lib/metadata";
import { siteConfig } from "@/lib/site";
import { contactGraph } from "@/lib/structured-data";
import { resolveLocale } from "@/lib/i18n/config";

type Props = { params: Promise<{ locale: string }> };

const { author, contactEmail, replyTime, bookingUrl, social } = siteConfig;

/** Spec §8. The reply-time clause is said only once the owner has set one (`siteConfig.replyTime`). */
const SEO = {
  title: `Contact ${author.name} — Power BI & Fabric Consultant | ${siteConfig.name}`,
  description: `Tell me about your Power BI, Microsoft Fabric, data engineering or n8n automation project. The first call is free${replyTime ? `; I reply within ${replyTime}` : ""}.`,
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  // The canonical is the bare /contact: `?from=` is read in the browser, and the page has no other query states.
  return buildMetadata({
    title: SEO.title,
    absoluteTitle: true,
    description: SEO.description,
    path: "/contact",
    locale: resolveLocale(locale),
  });
}

/**
 * The contact page (owner's redesign, 12-02; spec `.log/report/page - contact/SPEC.md`): one screen whose single job is
 * a sent message. The form on the left, other ways and what happens next on the right. Static: the case-study prefill
 * (`?from=`) is read in the browser, and a no-JS POST runs the Server Action and renders the result.
 */
export default async function ContactPage({ params }: Props) {
  const { locale } = await params;
  const l = resolveLocale(locale);
  // When this page was rendered: the no-JS fill-time check (the form sends how long it was open when JS runs).
  const startedAt = new Date().getTime();
  const a = contact.aside;

  return (
    <div className={`${interFontVariable} ${s.root}`}>
      <JsonLd data={contactGraph(l, SEO.description)} />
      <div className={s.container}>
        <section aria-labelledby="ct-title" className={s.main}>
          <div className={s.head}>
            <span className={s.eyebrow}>{contact.eyebrow}</span>
            <h1 id="ct-title" className={s.h1}>
              {contact.title}
            </h1>
            <p className={s.lede}>
              {contact.intro}
              {replyTime && ` ${fill(contact.replySentence, { replyTime })}`}
            </p>
          </div>
          <ContactForm
            showcases={contactShowcases()}
            page
            startedAt={startedAt}
          />
        </section>

        <aside className={s.aside}>
          <section aria-labelledby="ct-other" className={s.ways}>
            <h2 id="ct-other" className={s.asideLabel}>
              {a.otherWays}
            </h2>
            <EmailRow
              email={contactEmail}
              copyLabel={a.copy}
              copiedLabel={a.copied}
            />
            {/* Only with a booking link (siteConfig.bookingUrl, empty until the owner gives one). */}
            {bookingUrl && (
              <a
                href={bookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={s.way}
                {...ga("calendar_click", undefined, "contact")}
              >
                <span className={s.wayName}>{a.book}</span>
                <span className={s.wayAction}>{a.bookAction}</span>
              </a>
            )}
            {social.linkedin && (
              <a
                href={social.linkedin}
                target="_blank"
                rel="me noopener noreferrer"
                className={s.way}
              >
                <span className={s.wayName}>{a.linkedin}</span>
                <span className={s.wayAction}>{a.linkedinAction}</span>
              </a>
            )}
          </section>

          <section aria-labelledby="ct-next" className={s.next}>
            <h2 id="ct-next" className={s.asideLabel}>
              {a.next}
            </h2>
            <ol className={s.steps}>
              {contact.nextSteps.map((step, i) => (
                <li key={step}>
                  <span aria-hidden="true" className={s.stepNo}>
                    {i + 1}
                  </span>
                  <span>{withReplyTime(step, replyTime)}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Always on: the site has no availability switch (the footer says "Available" on every page). */}
          <p className={s.available}>
            <span aria-hidden="true" className={s.dot} />
            {a.available}
          </p>
        </aside>
      </div>
    </div>
  );
}
