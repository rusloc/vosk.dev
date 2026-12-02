import { Fragment } from "react";
import { ChangeConsentButton } from "@/components/analytics";
import { siteConfig } from "@/lib/site";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const FIELDS = ["what", "why", "where", "kept", "consent"] as const;

/**
 * The privacy text, one copy for both places it shows (owner, 12-02, round 4): the /privacy page (no-JS fallback, and
 * the target of the /lp/* pages and the Ads account) and the `#privacy` pop-up on the site pages (`privacy-popup.tsx`,
 * which loads it on open). Everything after the title and the lede: every place the site collects data, one block per
 * collection point, then the logs, who runs the site and how to ask for your data (owner, 12-01).
 */
export function PrivacyBody({ t }: { t: Dictionary["privacy"] }) {
  const h2 = "text-lg font-semibold tracking-tight";

  return (
    <>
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
          {siteConfig.author.name} {t.whoBody}{" "}
          <a
            href={`mailto:${siteConfig.contactEmail}`}
            className="text-primary hover:underline"
          >
            {siteConfig.contactEmail}
          </a>
          .
        </p>
      </section>

      <section className="mt-8 max-w-prose">
        <h2 className={h2}>{t.rightsTitle}</h2>
        <p className="mt-3">{t.rightsBody}</p>
        <div className="mt-6">
          <ChangeConsentButton label={t.changeChoice} />
        </div>
      </section>
    </>
  );
}
