import { Fragment } from "react";
import type { Metadata } from "next";
import { Container } from "@/components/container";
import { PageHeader } from "@/components/page-header";
import { ChangeConsentButton } from "@/components/analytics";
import { buildMetadata } from "@/lib/metadata";
import { siteConfig } from "@/lib/site";
import { resolveLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const t = getDictionary(l).privacy;
  // A legal page, not a search target: linked from /about, the consent card and the ad landing pages, kept out of the
  // index and the sitemap.
  return buildMetadata({
    title: t.title,
    description: t.metaDescription,
    path: "/privacy",
    locale: l,
    robots: { index: false, follow: true },
  });
}

const FIELDS = ["what", "why", "where", "kept", "consent"] as const;

/**
 * Every place the site collects data (owner, 12-01): one block per collection point, then the logs, who runs the site
 * and how to ask for your data. Each line is a fact about the code; the dictionary note names the sources.
 */
export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const t = getDictionary(l).privacy;
  const h2 = "text-lg font-semibold tracking-tight";
  const mail = (
    <a
      href={`mailto:${siteConfig.contactEmail}`}
      className="text-primary hover:underline"
    >
      {siteConfig.contactEmail}
    </a>
  );

  return (
    <Container className="py-10 sm:py-12">
      <PageHeader title={t.title}>{t.lede}</PageHeader>
      <p className="text-muted-foreground mt-2 text-sm">{t.updated}</p>
      <p className="mt-6 max-w-prose">{t.intro}</p>

      {t.items.map((item) => (
        <section key={item.title} className="mt-8 max-w-prose">
          <h2 className={h2}>{item.title}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {FIELDS.map((f) => (
              <Fragment key={f}>
                <dt className="text-muted-foreground">{t.labels[f]}</dt>
                <dd>{item[f]}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      ))}

      <section className="mt-8 max-w-prose">
        <h2 className={h2}>{t.logsTitle}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
          {t.logs.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <section className="mt-8 max-w-prose">
        <h2 className={h2}>{t.whoTitle}</h2>
        <p className="mt-3">
          {siteConfig.author.name} {t.whoBody} {mail}.
        </p>
      </section>

      <section className="mt-8 max-w-prose">
        <h2 className={h2}>{t.rightsTitle}</h2>
        <p className="mt-3">{t.rightsBody}</p>
        <div className="mt-6">
          <ChangeConsentButton label={t.changeChoice} />
        </div>
      </section>
    </Container>
  );
}
