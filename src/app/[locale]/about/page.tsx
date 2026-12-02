import type { Metadata } from "next";
import "@/app/page-tokens.css";
import { JsonLd } from "@/components/json-ld";
import { GlitchPhoto } from "@/components/about/glitch-photo";
import { ExperienceContent } from "@/components/about/experience-content";
import {
  ExperienceDialog,
  ExperienceOpen,
} from "@/components/about/experience-dialog";
import { ContactChatLink } from "@/components/livechat/contact-chat-link";
import { interFontVariable } from "@/components/inter-font";
import s from "@/components/about/about.module.css";
import cta from "@/components/cta-button.module.css";
import { about, CERTS_ON_PAGE, CLIENTS_ON_PAGE, fitOnPage } from "@/lib/about";
import { ga } from "@/lib/analytics";
import { buildMetadata } from "@/lib/metadata";
import { aboutGraph } from "@/lib/structured-data";
import { localizedPath, resolveLocale } from "@/lib/i18n/config";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const m = buildMetadata({
    title: about.seo.title,
    absoluteTitle: true,
    description: about.seo.description,
    path: "/about",
    locale: l,
    // The page's own card (./opengraph-image.tsx): name and role.
    images: [
      {
        url: "/about/opengraph-image",
        width: 1200,
        height: 630,
        alt: `${about.name}, ${about.role}`,
      },
    ],
  });
  return { ...m, openGraph: { ...m.openGraph, type: "profile" } };
}

/** The arrow on Contact now. */
function Arrow() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/**
 * Who is behind the site (owner-approved redesign, 12-02): one screen, one action (Contact now). The hero, then the
 * clients' logos, then the certifications; experience, how we'd work and the tools are in the Experience pop-up.
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const clients = fitOnPage(about.clients, CLIENTS_ON_PAGE);
  const certs = fitOnPage(about.certifications, CERTS_ON_PAGE);
  const contactHref = localizedPath(l, "/contact");
  // Two rows of logos (more than 8 cells) or of certifications (more than 4): the CSS tightens the spacing on short
  // desktop windows so the page still fits one screen.
  const cells = (n: number, more: number) => n + (more > 0 ? 1 : 0);
  const dense =
    cells(clients.shown.length, clients.more) > 8 ||
    cells(certs.shown.length, certs.more) > 4;

  return (
    <div
      className={`${interFontVariable} ${s.root}`}
      data-dense={dense || undefined}
    >
      <JsonLd data={aboutGraph()} />
      <div className={s.container}>
        <section className={s.hero}>
          <div className={s.text}>
            {about.available ? (
              <p className={s.available}>
                <span aria-hidden="true" className={s.dot} />
                {about.availableLabel}
              </p>
            ) : null}
            <h1 className={s.h1}>
              {about.name}
              <span className={s.role}>{about.role}</span>
            </h1>
            <p className={s.intro}>{about.intro}</p>
            <nav aria-label="What I do" className={`${s.links} ${s.services}`}>
              {about.services.map((sv) => (
                <a
                  key={sv.kind}
                  href={localizedPath(l, sv.href)}
                  {...ga("service_link_click", sv.kind)}
                >
                  {sv.label}
                </a>
              ))}
            </nav>
            <div className={s.ctaRow}>
              <ContactChatLink
                href={contactHref}
                from="about"
                className={`${cta.cta} ${cta.accent} ${s.contact}`}
                {...ga("contact_click", undefined, "about_hero")}
              >
                Contact now
                <Arrow />
              </ContactChatLink>
              <ExperienceOpen className={s.textButton}>
                Experience &amp; how I work
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </ExperienceOpen>
            </div>
            <nav aria-label="Contacts" className={`${s.links} ${s.contacts}`}>
              {about.contacts.map((c) =>
                c.kind === "email" ? (
                  <a
                    key={c.kind}
                    href={c.href}
                    {...ga("email_click", undefined, "about")}
                  >
                    {c.label}
                  </a>
                ) : (
                  <a
                    key={c.kind}
                    href={c.href}
                    target="_blank"
                    rel="me noopener noreferrer"
                  >
                    {c.label}
                  </a>
                ),
              )}
            </nav>
          </div>
          <GlitchPhoto {...about.photo} />
        </section>

        <section aria-labelledby="about-clients" className={s.row}>
          <h2 id="about-clients" className={s.label}>
            Clients
          </h2>
          <ul className={s.logos}>
            {clients.shown.map((c) => {
              const img = (
                // eslint-disable-next-line @next/next/no-img-element -- small static logos (SVG): no optimiser needed
                <img
                  src={c.logo}
                  alt={c.name}
                  width={c.width}
                  height={c.height}
                  loading="lazy"
                  decoding="async"
                  className={`${s.logoImg}${c.tall ? ` ${s.logoTall}` : ""}`}
                />
              );
              return (
                <li key={c.name} className={s.logo}>
                  {c.href ? (
                    <a href={c.href} target="_blank" rel="noopener noreferrer">
                      {img}
                    </a>
                  ) : (
                    img
                  )}
                </li>
              );
            })}
            {clients.more > 0 ? (
              <li className={s.logo}>
                <ExperienceOpen section="experience-clients" className={s.more}>
                  +{clients.more} more
                </ExperienceOpen>
              </li>
            ) : null}
          </ul>
        </section>

        <section aria-labelledby="about-certs" className={s.row}>
          <h2 id="about-certs" className={`${s.label} ${s.labelCerts}`}>
            Certifications
          </h2>
          <ul className={s.certs}>
            {certs.shown.map((c) => (
              <li key={c.verifyUrl}>
                <a
                  href={c.verifyUrl}
                  target="_blank"
                  rel="noopener"
                  title={`Verify ${c.name} on ${c.issuer}`}
                  className={s.cert}
                  {...ga("cert_verify_click", c.code ?? c.name)}
                >
                  {c.badge ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a 48px badge
                    <img
                      src={c.badge}
                      alt=""
                      width={48}
                      height={48}
                      className={s.badge}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`${s.badge} ${s.badgeTile}`}
                    >
                      {c.code}
                    </span>
                  )}
                  <span className={s.certText}>
                    <span className={s.certName}>{c.name}</span>
                    <span className={s.certMeta}>
                      {c.issuer} · verify <span aria-hidden="true">↗</span>
                    </span>
                  </span>
                </a>
              </li>
            ))}
            {certs.more > 0 ? (
              <li className={s.certMore}>
                <ExperienceOpen
                  section="experience-certifications"
                  className={s.more}
                >
                  +{certs.more} more
                </ExperienceOpen>
              </li>
            ) : null}
          </ul>
        </section>
      </div>

      <ExperienceDialog contactHref={contactHref}>
        <ExperienceContent
          about={about}
          allClients={clients.more > 0}
          allCerts={certs.more > 0}
        />
      </ExperienceDialog>
    </div>
  );
}
