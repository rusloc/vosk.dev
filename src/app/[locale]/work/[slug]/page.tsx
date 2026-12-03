import { Fragment } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/app/page-tokens.css";
import { BackLink } from "@/components/back-link";
import { JsonLd } from "@/components/json-ld";
import { JsReportLazy } from "@/components/js-report-lazy";
import { ContactChatLink } from "@/components/livechat/contact-chat-link";
import { N8nWorkflow } from "@/components/n8n-workflow";
import { Modal, ModalTrigger, WhenOpened } from "@/components/dialog/modal";
import {
  CEO_DIGEST_CHAT_COPY,
  CEO_DIGEST_SUGGESTIONS,
} from "@/components/chat/ask-ai";
import { ChatPanelLazy } from "@/components/chat/chat-panel-lazy";
import { interFontVariable } from "@/components/inter-font";
import { SalesDashboardLazy } from "@/components/sales-dashboard-lazy";
import {
  ArrowRight,
  Check,
  Chevron,
  KindIcon,
  Play,
  Sparkle,
} from "@/components/showcase/icons";
import { FlowIcon } from "@/components/showcase/flow-icon";
import { ReportModal } from "@/components/showcase/report-modal";
import { RichText } from "@/components/showcase/rich-text";
import s from "@/components/showcase/showcase.module.css";
import { TestFlow } from "@/components/showcase/test-flow";
import flow from "@/components/showcase/test-flow.module.css";
import { SupersetEmbedLazy } from "@/components/superset-embed-lazy";
import { SupplierInboxReplayLazy } from "@/components/supplier-inbox/replay-lazy";
import cta from "@/components/cta-button.module.css";
import { getSupplierInboxReplay } from "@/lib/supplier-inbox/replay";
import { env } from "@/lib/env";
import { getPostBySlug } from "@/lib/content";
import { ga } from "@/lib/analytics";
import {
  CHAT_REPORTS,
  REPORT_HASHES,
  REPORT_QUERY_KEYS,
} from "@/lib/js-reports";
import { hasN8nFlow } from "@/lib/n8n-flows";
import { buildMetadata } from "@/lib/metadata";
import { siteConfig } from "@/lib/site";
import { getSalesDashboardData } from "@/lib/sales-dashboard";
import {
  KIND,
  buildShowcaseView,
  relatedShowcases,
  type ShowcaseView,
} from "@/lib/showcase-view";
import {
  breadcrumbGraph,
  showcaseFaqGraph,
  showcaseGraph,
} from "@/lib/structured-data";
import {
  getShowcase,
  getShowcaseSlugs,
  isJsReportLive,
  localize,
  showcases,
  type LocalizedShowcase,
} from "@/lib/work";
import { locales, localizedPath, resolveLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type Props = { params: Promise<{ locale: string; slug: string }> };

// ISR, for the Cube showcase: queried at build, re-queried at most once a day and in the
// background — a visitor is always served the cached page, so Cube's free tier (1,000
// requests/day, cold start after 30 idle minutes) is never visitor-facing (docs/08 §3).
// The iframe showcases fetch nothing, so for them this is a no-op rebuild.
export const revalidate = 86400;

export function generateStaticParams() {
  return locales.flatMap((locale) =>
    getShowcaseSlugs().map((slug) => ({ locale, slug })),
  );
}

/** The env-dependent half of the view: whether the web flavour opens, and which chat the item has. */
function viewOf(showcase: LocalizedShowcase): ShowcaseView {
  const chatOn = process.env.CHAT_ENABLED === "1";
  // a JS report, or the web report of an n8n showcase (Office cost, 12-03)
  const report = reportOf(showcase);
  const webLive = report ? isJsReportLive(report) : true;
  const chat =
    showcase.platform === "js" &&
    CHAT_REPORTS.has(showcase.report) &&
    webLive &&
    chatOn
      ? "report"
      : showcase.platform === "automation" && showcase.chat && chatOn
        ? "data"
        : null;
  return buildShowcaseView(showcase, { webLive, chat });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const l = resolveLocale(locale);
  const source = getShowcase(slug);
  if (!source) return { title: "Not found", robots: { index: false } };
  const showcase = localize(source, l);
  const view = viewOf(showcase);

  const meta = buildMetadata({
    title: view.seoTitle,
    description: view.description,
    path: `/work/${slug}`,
    locale: l,
    // The showcase's own card from ./opengraph-image.tsx (1200×630).
    images: [
      {
        url: `/work/${slug}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: showcase.title,
      },
    ],
    ...(showcase.noindex
      ? { robots: { index: false, follow: true } as const }
      : {}),
  });
  return { ...meta, openGraph: { ...meta.openGraph, type: "article" } };
}

/** The report drawn on the site, for the two platforms that carry one: a `js` entry, an `automation` entry with a web report. */
function reportOf(showcase: LocalizedShowcase) {
  return showcase.platform === "js" || showcase.platform === "automation"
    ? showcase.report
    : undefined;
}

/** The launcher's image until the owner's screenshot arrives (owner, 12-02: "mock the missing assets"). */
const MOCK_IMAGE = {
  powerbi: "/images/work/mock-report.svg",
  "web-report": "/images/work/mock-report.svg",
  automation: "/images/work/mock-workflow.svg",
  agent: "/images/work/mock-agent.svg",
} as const;

export default async function ShowcasePage({ params }: Props) {
  const { locale, slug } = await params;
  const l = resolveLocale(locale);
  const dict = getDictionary(l);
  const t = dict.work;
  const source = getShowcase(slug);
  if (!source) notFound();

  const showcase = localize(source, l);
  const { title } = showcase;
  const view = viewOf(showcase);
  const kind = KIND[view.kind];
  const article = showcase.articleSlug
    ? getPostBySlug(showcase.articleSlug)
    : null;
  const related = relatedShowcases(
    showcase,
    showcases.filter((x) => !x.noindex).map((x) => localize(x, l)),
  );
  const canvas =
    showcase.platform === "automation" && (await hasN8nFlow(showcase.workflow));
  const email =
    showcase.platform === "automation" ? showcase.test.email : undefined;

  // The media dialog: a report (and the agent's replay) is #report, a workflow #workflow.
  const media =
    view.kind === "automation"
      ? view.workflowSteps.length > 0 || canvas
        ? "workflow"
        : null
      : "report";
  const mediaGa =
    view.kind === "automation"
      ? ga("report_open", slug, "n8n_workflow")
      : view.kind === "agent"
        ? ga("report_open", slug, "agent_run")
        : ga("report_open", slug, view.powerBi ? "power_bi" : "web_report");

  const dataShort = {
    synthetic: "synthetic data",
    client: "real figures, names anonymised",
    anonymised: "anonymised data",
  }[showcase.data];
  const dataNote =
    showcase.data === "synthetic"
      ? `Synthetic data${view.todayNote ? `, “today” set to ${view.todayNote}` : ""}`
      : t.dataLabel[showcase.data];
  const contactHref = localizedPath(l, "/contact");
  const pricingHref = localizedPath(l, "/services");

  /**
   * "Contact now": the live chat when it is on, `/contact?from={slug}` otherwise (owner, 12-02). The site orange with
   * the white glare, at the home "Showcase" button's size (owner, 12-02, third round); the hero one has an arrow.
   */
  const contact = (location: string, size: "lg" | "sm") => (
    <ContactChatLink
      href={contactHref}
      from={slug}
      className={`${cta.cta} ${cta.flare} ${s.contact}`}
      {...ga("contact_click", slug, location)}
    >
      Contact now
      {size === "lg" && <ArrowRight />}
    </ContactChatLink>
  );
  const dialogCta = (location: string, pricing = false) => (
    <div className={s.dialogCta}>
      <span>Want this for your data?</span>
      {pricing && (
        <Link
          href={pricingHref}
          className={`${cta.cta} ${cta.outline}`}
          {...ga("pricing_click", slug, location)}
        >
          See pricing
        </Link>
      )}
      {contact(location, "sm")}
    </div>
  );

  // The web flavour, server-rendered as a lazy client component: nothing of it loads before the dialog opens.
  const report = reportOf(showcase);
  const web =
    report && view.web ? (
      <JsReportLazy report={report} chat={view.chat === "report"} />
    ) : showcase.platform === "cube" ? (
      <div className="p-4 sm:p-6">
        <SalesDashboardLazy
          data={await getSalesDashboardData()}
          labels={dict.salesDashboard}
        />
      </div>
    ) : showcase.platform === "superset" ? (
      <SupersetEmbedLazy
        domain={env.NEXT_PUBLIC_SUPERSET_DOMAIN}
        slug={showcase.slug}
        embedId={showcase.embedId}
        title={`${title} — ${kind.label}`}
        loadingLabel={t.dashboardLoading}
        errorLabel={t.dashboardError}
      />
    ) : showcase.platform === "agent" ? (
      <SupplierInboxReplayLazy replay={await getSupplierInboxReplay()} />
    ) : undefined;

  const trail = [
    { name: t.breadcrumbHome, path: "/" },
    { name: t.title, path: "/work" },
    { name: title },
  ];

  const step = (text: string) => (
    <RichText text={text} email={email} linkClassName={s.link} />
  );
  const samples = showcase.platform === "automation" && showcase.test.samples;
  // An n8n flow with a web report (Office cost, 12-03): the launcher carries two pills, "Workflow" and "Report".
  const twoPills = media === "workflow" && view.web;
  const launcherAlt =
    view.screenshot?.alt ??
    `Preview of the ${title} ${view.kind === "automation" ? "workflow" : view.kind === "agent" ? "agent" : "report"}`;
  const launcherImage = (
    <Image
      src={view.screenshot?.src ?? MOCK_IMAGE[view.kind]}
      alt={launcherAlt}
      width={960}
      height={540}
      priority
      unoptimized
      sizes="(min-width: 1024px) 480px, 100vw"
    />
  );
  const pillTop = (
    <span className={s.pillTop}>
      {view.kind === "powerbi" && view.web
        ? "Power BI + web report"
        : kind.label}
      {view.screenshot?.pages ? ` · ${view.screenshot.pages} pages` : ""}
    </span>
  );

  return (
    <div className={`home-hero ${interFontVariable} ${s.root}`}>
      <JsonLd data={breadcrumbGraph(l, trail)} />
      {!showcase.noindex && (
        <>
          <JsonLd
            data={showcaseGraph(l, {
              slug,
              title,
              description: view.description,
              kindLabel: kind.label,
              keywords: view.caseStudy.pipeline,
              published: showcase.published,
              updated: showcase.updated,
              articleSlug: article?.slug,
            })}
          />
          <JsonLd data={showcaseFaqGraph(view.faq)} />
        </>
      )}

      <div className={s.inner}>
        {/* One way back, not a crumb trail (owner, 12-02, second round). The BreadcrumbList JSON-LD above still
            describes the Home → Showcase → title hierarchy this link walks up. */}
        <BackLink href={localizedPath(l, "/work")} label={t.backToShowcase} />

        <div className={s.grid}>
          <div className={s.left}>
            <ul className={s.chips} aria-label="About this item">
              <li className={s.chip}>
                <KindIcon kind={view.kind} />
                {view.kindChip}
              </li>
              {view.chips.map((c) => (
                <li key={c} className={s.chip}>
                  {c}
                </li>
              ))}
              <li className={s.chip}>{t.dataLabel[showcase.data]}</li>
            </ul>
            <h1 className={s.h1}>{title}</h1>
            <p className={s.lede}>{view.lede}</p>
            <ul className={s.bullets}>
              {view.about.map((point, i) => (
                <li key={i}>
                  <Check />
                  <span>
                    <RichText text={point} />
                  </span>
                </li>
              ))}
            </ul>
            {/* The demo's test as a line of icons, each opening its step (owner, 12-03): the entry's `test.flow`. Its
                copy, the sample links and the icons are rendered here, on the server. */}
            {view.testFlow.length > 0 && (
              <TestFlow
                label={t.howToTestHeading}
                className={s.testFlow}
                steps={view.testFlow.map((item) => ({
                  label: item.label,
                  icon: <FlowIcon name={item.icon} />,
                  content: (
                    <>
                      <p>{step(item.text)}</p>
                      {item.action === "samples" && samples && (
                        <ul className={flow.files}>
                          {samples.map((sample, i) => (
                            <li key={sample.href}>
                              <a href={sample.href} download className={s.link}>
                                {sample.name ??
                                  t.sampleName.replace("{n}", String(i + 1))}
                              </a>{" "}
                              <span>{sample.note}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {item.action === "report" && (
                        <ModalTrigger
                          target="report"
                          className={flow.action}
                          {...ga("report_open", slug, "web_report")}
                        >
                          Open the web report →
                        </ModalTrigger>
                      )}
                    </>
                  ),
                }))}
              />
            )}
            {/* Contact now with "Free first call" centred under it, Ask AI / Try the chat, the "See pricing ›" link
                (owner, 12-02, round 4: no "Available" here, no case-study button; the case study stays in the HTML in
                its #case-study dialog below, for search). */}
            <div className={s.ctaRow}>
              <div className={s.contactGroup}>
                {contact("hero", "lg")}
                <span className={s.freeCall}>Free first call</span>
              </div>
              {view.chat && (
                <ModalTrigger
                  target="chat"
                  className={`${cta.cta} ${cta.outline} ${s.ask}`}
                  {...ga("chat_open", slug)}
                >
                  <Sparkle />
                  {view.kind === "automation" ? "Try the chat" : t.askAi}
                </ModalTrigger>
              )}
              {/* A text link like /about's "Let's work together ›", at the button's 14px (owner, 12-02, round 5). */}
              <Link
                href={pricingHref}
                className={s.pricing}
                {...ga("pricing_click", slug, "hero")}
              >
                See pricing
                <Chevron />
              </Link>
            </div>
          </div>

          <div className={s.right}>
            {media && twoPills && (
              // Two pop-ups, so two real buttons over the image, on one line (owner, 12-03). The image opens the
              // workflow for a mouse only: out of the tab order and the accessibility tree, the "Workflow" pill is
              // the same control with a name.
              <div className={`${s.launcher} ${s.launcherDuo}`}>
                <ModalTrigger
                  target="workflow"
                  className={s.launcherImage}
                  tabIndex={-1}
                  aria-hidden="true"
                  {...mediaGa}
                >
                  {launcherImage}
                </ModalTrigger>
                {pillTop}
                <div className={s.pillRow}>
                  <ModalTrigger
                    target="workflow"
                    className={`${cta.cta} ${s.pillPlay}`}
                    aria-label={`Workflow: view the ${title} workflow in a pop-up`}
                    {...mediaGa}
                  >
                    <Play />
                    Workflow
                  </ModalTrigger>
                  <ModalTrigger
                    target="report"
                    className={`${cta.cta} ${s.pillPlay}`}
                    aria-label={`Report: open the ${title} web report in a pop-up`}
                    {...ga("report_open", slug, "web_report")}
                  >
                    <FlowIcon name="report" size={16} />
                    Report
                  </ModalTrigger>
                </div>
              </div>
            )}
            {media && !twoPills && (
              <ModalTrigger
                target={media}
                className={`${cta.host} ${s.launcher}`}
                aria-label={
                  view.kind === "automation"
                    ? `View the ${title} workflow in a pop-up`
                    : view.kind === "agent"
                      ? `Watch the ${title} agent run in a pop-up`
                      : `Open the interactive ${title} report in a pop-up`
                }
                {...mediaGa}
              >
                {launcherImage}
                {pillTop}
                <span
                  className={`${cta.cta} ${s.pillPlay} ${view.kind === "automation" ? s.pillBottom : ""}`}
                >
                  <Play />
                  {view.kind === "automation"
                    ? "View the workflow"
                    : view.kind === "agent"
                      ? "Watch the agent run"
                      : "Open interactive report"}
                </span>
              </ModalTrigger>
            )}
            <section className={s.glance} aria-labelledby="at-a-glance">
              <h2 id="at-a-glance" className={s.label}>
                At a glance
              </h2>
              <dl>
                {view.glance.map((row) => (
                  <div key={row.label} className={s.row}>
                    <dt>{row.label}</dt>
                    <dd>
                      {/* A "a · b" value (the stack) wraps only between its parts, its dot ending the line. */}
                      {row.value.split(" · ").map((part, i, parts) =>
                        parts.length === 1 ? (
                          part
                        ) : (
                          <Fragment key={i}>
                            {i > 0 && " "}
                            <span className={s.part}>
                              {part}
                              {i < parts.length - 1 && " ·"}
                            </span>
                          </Fragment>
                        ),
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {/* The bottom strip: "More:" only (owner, 12-02, second round: the Try-it steps are gone; an n8n demo's test
            steps live in its #workflow pop-up, or in the icon line above when the entry has one). */}
        {related.length > 0 && (
          <nav aria-label={t.relatedTitle} className={`${s.strip} ${s.more}`}>
            <span className={s.moreLabel}>More:</span>
            {related.map((r) => (
              <Link
                key={r.slug}
                href={localizedPath(l, `/work/${r.slug}`)}
                className={s.link}
                {...ga("select_content", r.slug, "related_showcase")}
              >
                {r.title}
              </Link>
            ))}
            <Link href={localizedPath(l, "/work")} className={s.link}>
              All →
            </Link>
          </nav>
        )}
        {/* The data note (the site footer is shared; owner, 12-02: on the page itself). */}
        <p className={s.dataNote}>{dataNote}</p>
      </div>

      {/* ---------- the dialogs: rendered here, hidden until opened (SPEC §4, §9) ---------- */}
      {(media === "report" || (view.kind === "automation" && view.web)) && (
        <ReportModal
          id="report"
          title={title}
          sub={{
            powerbi: `Live Power BI report · ${dataShort}`,
            web:
              view.kind === "agent"
                ? `Agent run · ${dataShort}`
                : `Live web report · ${dataShort}`,
          }}
          powerBi={view.powerBi}
          web={web}
          defaultFormat="powerbi"
          arrival={
            showcase.platform === "js" && view.web
              ? {
                  query: REPORT_QUERY_KEYS[showcase.report],
                  hashes: REPORT_HASHES[showcase.report],
                }
              : undefined
          }
          pages={view.reportPages}
          phoneNote="Best on a larger screen"
          slug={slug}
          footer={
            <>
              <span className={s.dialogNote}>
                {dataNote}
                {view.chat === "report"
                  ? " · ask the AI chat about any number"
                  : ""}
              </span>
              {dialogCta("report_modal")}
            </>
          }
        />
      )}

      {media === "workflow" && showcase.platform === "automation" && (
        <Modal
          id="workflow"
          maxWidth={1180}
          title={`n8n workflow: ${title}`}
          footer={
            <>
              {view.chat === "data" ? (
                <ModalTrigger
                  target="chat"
                  className={s.textButton}
                  {...ga("chat_open", slug)}
                >
                  Try the chat →
                </ModalTrigger>
              ) : view.web ? (
                <ModalTrigger
                  target="report"
                  className={s.textButton}
                  {...ga("report_open", slug, "web_report")}
                >
                  Open the web report →
                </ModalTrigger>
              ) : (
                <span className={s.dialogNote}>{dataNote}</span>
              )}
              {dialogCta("workflow_modal")}
            </>
          }
        >
          {/* "Try it yourself": not for an entry whose test is the page's icon line (`view.tryIt` is empty then). */}
          {view.tryIt.length > 0 && (
            <div className={s.test}>
              <h2 className={s.label}>{t.howToTestHeading}</h2>
              <ol className={s.steps}>
                {view.tryIt.map((item, i) => (
                  <li key={i}>
                    <span className={s.num} aria-hidden="true">
                      {i + 1}
                    </span>
                    {item.action === "chat" && view.chat ? (
                      <ModalTrigger
                        target="chat"
                        className={s.stepButton}
                        {...ga("chat_open", slug)}
                      >
                        {step(item.text)}
                      </ModalTrigger>
                    ) : (
                      <span>{step(item.text)}</span>
                    )}
                  </li>
                ))}
                {samples && (
                  <li>
                    {/* Native <details>, no client JS. */}
                    <details className={s.samples}>
                      <summary>
                        {showcase.test.samplesLabel ?? t.samplesLabel}
                      </summary>
                      <ul>
                        {samples.map((sample, i) => (
                          <li key={sample.href}>
                            <a href={sample.href} download className={s.link}>
                              {sample.name ??
                                t.sampleName.replace("{n}", String(i + 1))}
                            </a>{" "}
                            <span className={s.dialogNote}>{sample.note}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                )}
              </ol>
            </div>
          )}
          {view.workflowSteps.length > 0 && (
            <ol className={s.flow} aria-label="Workflow steps">
              {view.workflowSteps.map((w, i) => (
                <li key={w.tag}>
                  {i > 0 && (
                    <span className={s.arrow} aria-hidden="true">
                      →
                    </span>
                  )}
                  <div
                    className={`${s.card} ${w.emphasis === "ai" ? s.cardAi : ""} ${w.emphasis === "final" ? s.cardFinal : ""}`}
                  >
                    <span className={s.cardTag}>{w.tag}</span>
                    <span className={s.cardTitle}>{w.title}</span>
                    <span className={s.cardText}>{w.text}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {canvas && (
            <div className={s.canvas}>
              <WhenOpened>
                <N8nWorkflow
                  flow={showcase.workflow}
                  loadingLabel={t.workflowLoading}
                  errorLabel={t.workflowError}
                />
              </WhenOpened>
            </div>
          )}
        </Modal>
      )}

      {view.chat === "data" &&
        showcase.platform === "automation" &&
        showcase.chat && (
          <Modal
            id="chat"
            maxWidth={560}
            bodyClassName={s.reportBody}
            title={
              <>
                <span className={s.ask} aria-hidden="true">
                  <Sparkle />
                </span>
                <span>Ask AI · live demo</span>
                {view.todayNote && (
                  <span className={s.titleSub}>“today” = {view.todayNote}</span>
                )}
              </>
            }
            footer={
              <>
                <span className={s.dialogNote}>
                  {view.chatLimits ? `Limits: ${view.chatLimits}` : dataNote}
                </span>
                {dialogCta("chat_modal")}
              </>
            }
          >
            <div className={s.chatBody}>
              <WhenOpened>
                <ChatPanelLazy
                  endpoint={`/api/chat/${showcase.chat}`}
                  suggestions={CEO_DIGEST_SUGGESTIONS}
                  standalone={CEO_DIGEST_CHAT_COPY}
                />
              </WhenOpened>
            </div>
          </Modal>
        )}

      {view.chat === "report" && showcase.platform === "js" && (
        // Ask AI opens the web report with its chat already up (owner, 11-06).
        <Modal
          id="chat"
          maxWidth={1240}
          bodyClassName={s.reportBody}
          title={
            <>
              <span className={s.ask} aria-hidden="true">
                <Sparkle />
              </span>
              <span>Ask AI · live demo</span>
              <span className={s.titleSub}>{title}</span>
            </>
          }
          footer={
            <>
              <span className={s.dialogNote}>{dataNote}</span>
              {dialogCta("chat_modal")}
            </>
          }
        >
          <div className={s.frame}>
            <div className={s.frameFill}>
              <WhenOpened>
                <JsReportLazy report={showcase.report} chat chatOpen />
              </WhenOpened>
            </div>
          </div>
        </Modal>
      )}

      {/* The case study: no button opens it since 12-02 (round 4), but it stays server-rendered here, as the page's long
          text for search, and a shared `#case-study` link still opens it. */}
      <Modal
        id="case-study"
        tone="warm"
        maxWidth={820}
        title={`Case study: ${title}`}
        footer={dialogCta("case_study_modal", true)}
      >
        <div className={s.case}>
          {view.caseStudy.challenge && (
            <section>
              <h2>The challenge</h2>
              <p>{view.caseStudy.challenge}</p>
            </section>
          )}
          <section>
            <h2>How it&apos;s built</h2>
            <ul className={s.pipeline} aria-label="Pipeline">
              {view.caseStudy.pipeline.map((stage, i) => (
                <li key={stage}>
                  {i > 0 && (
                    <span className={s.arrow} aria-hidden="true">
                      →
                    </span>
                  )}
                  <span
                    className={`${s.stage} ${isFormatStage(stage, view) ? s.stageKind : ""}`}
                  >
                    {stage}
                  </span>
                </li>
              ))}
            </ul>
            {view.caseStudy.howBuilt && <p>{view.caseStudy.howBuilt}</p>}
            {article && (
              <p>
                {t.writeUp}:{" "}
                <Link
                  href={localizedPath(l, `/blog/${article.slug}`)}
                  className={s.link}
                >
                  {article.title}
                </Link>
              </p>
            )}
          </section>
          {view.caseStudy.results.length > 0 && (
            <section>
              <h2>Results</h2>
              <div className={s.results}>
                {view.caseStudy.results.map((r) => (
                  <div key={r.label} className={s.tile}>
                    <div className={s.tileValue}>{r.value}</div>
                    <div className={s.tileLabel}>{r.label}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section className={s.faq}>
            <h2>Questions</h2>
            <div>
              {view.faq.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </section>
          <p className={s.author}>
            <span className={s.avatar} aria-hidden="true">
              KV
            </span>
            <span>
              Built by{" "}
              <Link href={localizedPath(l, "/about")} className={s.link}>
                {siteConfig.author.name}
              </Link>{" "}
              · Microsoft Certified: Fabric Analytics Engineer (DP-600)
            </span>
          </p>
        </div>
      </Modal>
    </div>
  );
}

/** The pipeline chip that names the item's own format is drawn dark (SPEC §6). */
function isFormatStage(stage: string, view: ShowcaseView): boolean {
  const own = [
    KIND[view.kind].label,
    KIND[view.kind].short,
    ...(view.powerBi ? ["Power BI"] : []),
    ...(view.web ? ["Web report"] : []),
  ];
  return own.includes(stage);
}
