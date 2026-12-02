import type { About } from "@/lib/about";
import s from "./experience.module.css";

/**
 * The "Let's work together" pop-up's body (spec §7, second round 12-02), rendered on the server so the text is in the
 * initial HTML. Two columns from 760px: how we'd work (the four stages, each with a comment) left; the timing, the tools
 * and "Also" right; then every certification when the page could not show them all. The client list left the pop-up on
 * 12-02 (the page shows every logo). Absent facts render nothing (the owner's gaps, `lib/about.ts`).
 */
export function ExperienceContent({
  about,
  allCerts,
}: {
  about: About;
  /** True when the page shows "+N more" for the certifications: the full list goes here. */
  allCerts: boolean;
}) {
  const also = [
    about.yearsInBI ? `${about.yearsInBI} years in BI` : null,
    about.languages?.length ? `Languages: ${about.languages.join(", ")}` : null,
  ].filter(Boolean);

  return (
    <div className={s.body}>
      <section aria-labelledby="exp-h-work" className={s.main}>
        <h2 id="exp-h-work" className={s.h2}>
          How we&apos;d work
        </h2>
        <ol className={s.stages}>
          {about.howWeWork.map((step, i) => (
            <li key={step.title} className={s.stage}>
              <span aria-hidden="true" className={s.num}>
                {i + 1}
              </span>
              <div>
                <div className={s.stageTitle}>{step.title}</div>
                <p className={s.stageText}>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className={s.side}>
        <section aria-labelledby="exp-h-timing" className={s.block}>
          <h2 id="exp-h-timing" className={s.h2}>
            Timing
          </h2>
          <dl className={s.timing}>
            {about.timing.map((t) => (
              <div key={t.label}>
                <dt>{t.label}</dt>
                <dd>{t.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="exp-h-tools" className={s.block}>
          <h2 id="exp-h-tools" className={s.h2}>
            Tools
          </h2>
          <p className={s.tools}>{about.tools.join(" · ")}</p>
        </section>

        {also.length > 0 ? (
          <section aria-labelledby="exp-h-also" className={s.block}>
            <h2 id="exp-h-also" className={s.h2}>
              Also
            </h2>
            <p className={s.p}>{also.join(" · ")}</p>
          </section>
        ) : null}
      </div>

      {allCerts ? (
        <section
          id="experience-certifications"
          aria-labelledby="exp-h-certs"
          className={s.full}
        >
          <h2 id="exp-h-certs" className={s.h2}>
            All certifications
          </h2>
          <ul className={s.names}>
            {about.certifications.map((c) => (
              <li key={c.verifyUrl}>
                <a
                  href={c.verifyUrl}
                  target="_blank"
                  rel="noopener"
                  title={`Verify ${c.name} on ${c.issuer}`}
                >
                  {c.code ? `${c.code} · ` : ""}
                  {c.name}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
