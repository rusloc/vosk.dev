import type { About } from "@/lib/about";
import s from "./experience.module.css";

/**
 * The Experience pop-up's body (spec §7), rendered on the server so the text is in the initial HTML. Two columns from
 * 760px: the timeline left; how we'd work, tools and "Also" right; then every client and certification when the page
 * could not show them all. Absent facts render nothing (the owner's gaps, `lib/about.ts`).
 */
export function ExperienceContent({
  about,
  allClients,
  allCerts,
}: {
  about: About;
  /** True when the page shows "+N more" for the clients: the full list goes here. */
  allClients: boolean;
  allCerts: boolean;
}) {
  const also = [
    about.yearsInBI ? `${about.yearsInBI} years in BI` : null,
    about.languages?.length ? `Languages: ${about.languages.join(", ")}` : null,
  ].filter(Boolean);

  return (
    <div className={s.body}>
      <section
        id="experience-timeline"
        aria-labelledby="exp-h-experience"
        className={s.main}
      >
        <h2 id="exp-h-experience" className={s.h2}>
          Experience
        </h2>
        <ol className={s.timeline}>
          {about.experience.map((e) => (
            <li key={e.company} className={s.entry}>
              {e.years ? <span className={s.years}>{e.years}</span> : null}
              <div>
                <div className={s.what}>
                  {e.role ? `${e.role} · ` : ""}
                  {e.company}
                </div>
                {e.line ? <div className={s.line}>{e.line}</div> : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className={s.side}>
        <section aria-labelledby="exp-h-work" className={s.block}>
          <h2 id="exp-h-work" className={s.h2}>
            How we&apos;d work
          </h2>
          <ol className={s.steps}>
            {about.howWeWork.map((step) => (
              <li key={step.title}>
                <b>{step.title}.</b>
                {step.text ? ` ${step.text}` : ""}
              </li>
            ))}
          </ol>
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

      {allClients ? (
        <section
          id="experience-clients"
          aria-labelledby="exp-h-clients"
          className={s.full}
        >
          <h2 id="exp-h-clients" className={s.h2}>
            All clients
          </h2>
          <ul className={s.names}>
            {about.clients.map((c) => (
              <li key={c.name}>{c.name}</li>
            ))}
          </ul>
        </section>
      ) : null}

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
