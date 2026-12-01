import { Fragment } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/container";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { buildMetadata } from "@/lib/metadata";
import { aboutGraph } from "@/lib/structured-data";
import { siteConfig } from "@/lib/site";
import { ga } from "@/lib/analytics";
import cta from "@/components/cta-button.module.css";
import { localizedPath, resolveLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type Props = { params: Promise<{ locale: string }> };

/**
 * A profile row of the Contacts block. Until `siteConfig.social` holds a real URL it renders dull text: a link to a
 * platform's root would dead-end the visitor. `rel="me"` pairs with the Person's JSON-LD `sameAs`. Every row shares one
 * link text, so the `aria-label` names the platform (WCAG 2.5.3: it still contains the visible text).
 */
function Profile({
  url,
  platform,
  text,
  pending,
}: {
  url: string;
  platform: string;
  text: string;
  pending: string;
}) {
  if (!url) {
    return <span className="text-muted-foreground/60 italic">{pending}</span>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="me noopener noreferrer"
      aria-label={`${platform}: ${text}`}
      className="text-primary hover:underline"
    >
      {text}
    </a>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const t = getDictionary(l).about;
  // The title already names the person, so no "| Kirill Vosk" suffix (SEO spec T-05).
  return buildMetadata({
    title: t.metaTitle,
    absoluteTitle: true,
    description: t.metaDescription,
    path: "/about",
    locale: l,
  });
}

/** Who is behind the site (SEO spec T-05, 11-18): the facts the spec allows, the credential, the profiles. */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const t = getDictionary(l).about;
  const h2 = "text-lg font-semibold tracking-tight";

  return (
    <Container className="py-10 sm:py-12">
      <JsonLd data={aboutGraph()} />
      {/* From lg, two columns (owner, 11-27): the text on the left, the clients' logos as a column on the right with no
          heading. The column starts level with the name and its logos end on the container's right edge, the line of
          the nav's "Message" button (the nav uses the same max-width and padding). One column below lg, the logos in
          a wrapped row after the intro. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-x-16">
        <div className="lg:col-start-1">
          <PageHeader title={siteConfig.author.name}>{t.lede}</PageHeader>
        </div>

        <div className="mt-6 max-w-prose space-y-4 lg:col-start-1">
          {t.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>

        {/* Logos at one height, muted until hover; each opens the company's site in a new tab (owner, 11-27). From lg
            the first one is centred on the name's line (h-9 is the h1's line height), so it reads level with it.
            Hover and keyboard focus (owner, 12-01): the logo grows 20 % from its centre in 200 ms, ease-out, and takes
            its colours and a soft shadow. `scale` is a transform, so nothing around it moves; the gaps (2.5 rem across,
            1.75 rem down the lg column) easily hold the 10 % each side grows. Tailwind's hover applies only
            where the device can hover, so no sticky state on touch; reduced motion keeps the colour and drops the
            scale. */}
        <ul className="mt-10 flex flex-wrap items-center gap-x-10 gap-y-6 lg:col-start-2 lg:row-span-5 lg:row-start-1 lg:mt-0 lg:flex-col lg:items-end lg:gap-y-7 lg:self-start">
          {siteConfig.clients.map((c) => (
            <li
              key={c.name}
              className="lg:first:flex lg:first:h-9 lg:first:items-center"
            >
              <a
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group focus-visible:outline-primary block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                <Image
                  src={c.logo}
                  alt={c.name}
                  title={c.name}
                  width={c.width}
                  height={c.height}
                  className={`${"tall" in c ? "h-10" : "h-8"} w-auto origin-center opacity-70 grayscale transition duration-200 ease-out group-hover:opacity-100 group-hover:drop-shadow-md group-hover:grayscale-0 group-focus-visible:opacity-100 group-focus-visible:drop-shadow-md group-focus-visible:grayscale-0 motion-safe:group-hover:scale-120 motion-safe:group-focus-visible:scale-120`}
                />
              </a>
            </li>
          ))}
        </ul>

        <section className="mt-10 max-w-prose lg:col-start-1">
          <h2 className={h2}>{t.stackTitle}</h2>
          <ul className="text-muted-foreground mt-3 flex flex-wrap gap-2 text-sm">
            {t.stack.map((s) => (
              <li
                key={s}
                className="border-border rounded-full border px-3 py-1"
              >
                {s}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10 max-w-prose lg:col-start-1">
          <h2 className={h2}>{t.credentialTitle}</h2>
          <p className="mt-3">
            {t.credential}:{" "}
            <a
              href={siteConfig.dp600Url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              {t.linkCertificate}
            </a>
          </p>
        </section>

        {/* Moved here from /contact (owner, 11-20). A two-column grid, so the label column sizes to the longest label. */}
        <section className="mt-10 max-w-prose lg:col-start-1">
          <h2 className={h2}>{t.contactsTitle}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted-foreground">{t.labelName}</dt>
            <dd className="font-medium">{siteConfig.author.firstName}</dd>

            <dt className="text-muted-foreground">{t.labelEmail}</dt>
            <dd>
              <a
                href={`mailto:${siteConfig.contactEmail}`}
                className="text-primary hover:underline"
                {...ga("email_click", undefined, "about")}
              >
                {siteConfig.contactEmail}
              </a>
            </dd>

            {(
              [
                [t.labelLinkedin, siteConfig.social.linkedin],
                [t.labelUpwork, siteConfig.social.upwork],
                [t.labelGithub, siteConfig.social.github],
              ] as const
            ).map(([platform, url]) => (
              <Fragment key={platform}>
                <dt className="text-muted-foreground">{platform}</dt>
                <dd>
                  <Profile
                    url={url}
                    platform={platform}
                    text={t.linkProfile}
                    pending={t.linkPending}
                  />
                </dd>
              </Fragment>
            ))}
          </dl>
        </section>

        {/* The site's link to /privacy (owner, 12-01: moved here from the footer). The consent card and the /lp pages
            link to it too. */}
        <div className="mt-10 lg:col-start-1">
          <Link
            href={localizedPath(l, "/privacy")}
            className={`${cta.cta} ${cta.outline}`}
          >
            {t.privacyLink}
          </Link>
        </div>
      </div>
    </Container>
  );
}
