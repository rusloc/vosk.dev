import {
  SHOWCASE_PAGES,
  assertNoPlaceholders,
  estimate,
  defaultFaq,
  type ShowcasePage,
} from "./showcase-pages";
import type { LocalizedShowcase, PowerBiEmbed, TestFlowStep } from "./work";

/**
 * What the showcase item page renders (redesign, 12-02), built from a `lib/work.ts` entry and its page copy
 * (`lib/showcase-pages.ts`). Pure: the page passes in what depends on the server (env gates, the n8n export), so the
 * mapping is testable on its own.
 */

/** SPEC §2's kinds, plus the AI agent (the Supplier Inbox Copilot, 12-01). */
export type ItemKind = "powerbi" | "web-report" | "automation" | "agent";

export const KIND: Record<
  ItemKind,
  { label: string; plural: string; short: string }
> = {
  powerbi: { label: "Power BI", plural: "Power BI reports", short: "Power BI" },
  "web-report": {
    label: "Web report",
    plural: "Web reports",
    short: "Web report",
  },
  automation: {
    label: "n8n automation",
    plural: "Automations & AI",
    short: "n8n",
  },
  agent: { label: "AI agent", plural: "AI agents", short: "AI agent" },
};

/** Platforms map to kinds: a JS report with a published Power BI flavour is a Power BI item (owner, 12-02). */
export function itemKind(s: LocalizedShowcase): ItemKind {
  switch (s.platform) {
    case "power-bi":
      return "powerbi";
    case "js":
      return s.powerBi ? "powerbi" : "web-report";
    case "cube":
    case "superset":
      return "web-report";
    case "automation":
      return "automation";
    case "agent":
      return "agent";
  }
}

export type TryStep = { text: string; action?: "chat" };

export type ShowcaseView = {
  kind: ItemKind;
  /** The dark first chip: the kind, "+ AI chat" for an automation with a chat. */
  kindChip: string;
  chips: string[];
  lede: string;
  about: string[];
  /** The report formats the #report dialog switches between. */
  powerBi?: PowerBiEmbed;
  web: boolean;
  /** "report": Ask AI opens the web report with its chat up; "data": the standalone data chat (#chat). */
  chat: "report" | "data" | null;
  glance: { label: string; value: string }[];
  screenshot?: { src: string; alt: string; pages?: number };
  reportPages: { label: string; key: string }[];
  /**
   * An n8n demo's test steps, shown in its #workflow pop-up; empty for every other kind (owner, 12-02: no Try-it
   * strip), and for a demo whose test is the page's icon line (`testFlow`).
   */
  tryIt: TryStep[];
  /** The test as a line of icons under the bullets (owner, 12-03: Office cost); empty when the entry has none. */
  testFlow: TestFlowStep[];
  workflowSteps: NonNullable<ShowcasePage["workflowSteps"]>;
  chatLimits?: string;
  todayNote?: string;
  caseStudy: {
    challenge?: string;
    pipeline: string[];
    howBuilt?: string;
    results: { value: string; label: string }[];
  };
  faq: { q: string; a: string }[];
  /** `<title>` without the site suffix (≤ 46 characters, so ≤ 60 with it). */
  seoTitle: string;
  description: string;
};

const SUFFIX_ROOM = 60 - " | Kirill Vosk".length;

export function buildShowcaseView(
  s: LocalizedShowcase,
  env: {
    /** The web flavour can open (a JS report's reader URL is set; always for Cube, Superset). */
    webLive: boolean;
    /** CHAT_ENABLED is "1" and the report has a chat (CHAT_REPORTS) or the entry a data chat. */
    chat: "report" | "data" | null;
  },
): ShowcaseView {
  const page: ShowcasePage = SHOWCASE_PAGES[s.slug] ?? { stack: [] };
  const kind = itemKind(s);
  const powerBi =
    s.platform === "js"
      ? s.powerBi
      : s.platform === "power-bi"
        ? { embedUrl: s.embedUrl, href: s.href }
        : undefined;
  const web =
    s.platform === "js"
      ? env.webLive
      : s.platform === "automation"
        ? !!s.report && env.webLive // an n8n flow with a web report of what it loads (Office cost, 12-03)
        : s.platform === "cube" || s.platform === "superset";
  const two = !!powerBi && web;
  const chat = env.chat;

  const format =
    kind === "automation"
      ? chat === "data"
        ? "n8n workflow + AI chat"
        : web
          ? "n8n workflow + web report"
          : "n8n workflow"
      : kind === "agent"
        ? "AI agent, recorded runs"
        : two
          ? "Power BI + web report"
          : powerBi
            ? "Power BI"
            : "Web report";

  // an automation is priced at the automation floor unless its page copy opts into its size (Office cost, 12-03)
  const bySize = s.platform !== "automation" || !!page.priceBySize;
  const est = page.size && estimate(page.size, !bySize);
  const glance = [
    { label: "Format", value: format },
    { label: "Client", value: s.client },
    ...(page.stack.length
      ? [{ label: "Stack", value: page.stack.join(" · ") }]
      : []),
    // two rows, "Cost" and "Speed" (owner, 12-02, round 5; one "Estimated cost & delivery" row in round 4)
    ...(est
      ? [
          { label: "Cost", value: est.cost },
          { label: "Speed", value: est.speed },
        ]
      : []),
    ...(page.glance ?? []),
  ].slice(0, 6);

  const report = kind === "powerbi" || kind === "web-report";
  // a step that opens the web report is dropped while the report cannot open
  const testFlow =
    s.platform === "automation"
      ? (s.test.flow ?? []).filter((step) => step.action !== "report" || web)
      : [];
  const tryIt: TryStep[] =
    kind === "automation" && page.tryIt && testFlow.length === 0
      ? page.tryIt.map((t) => (typeof t === "string" ? { text: t } : t))
      : [];

  const derived = `${s.title} — ${KIND[kind].short} demo`;
  const view: ShowcaseView = {
    kind,
    kindChip:
      kind === "automation" && chat === "data"
        ? `${KIND.automation.label} + AI chat`
        : KIND[kind].label,
    chips: page.chips ?? [],
    lede: page.lede ?? s.summary,
    about: page.about ?? s.details,
    powerBi,
    web,
    chat,
    glance,
    screenshot: page.screenshot,
    reportPages: powerBi ? (page.reportPages ?? []) : [],
    tryIt,
    testFlow,
    workflowSteps: page.workflowSteps ?? [],
    chatLimits: page.chatLimits,
    todayNote: page.todayNote,
    caseStudy: {
      challenge: page.caseStudy?.challenge,
      pipeline: page.pipeline ?? page.stack,
      howBuilt: page.caseStudy?.howBuilt,
      results: page.caseStudy?.results ?? [],
    },
    faq:
      page.faq ??
      defaultFaq(
        report ? "report" : "automation",
        two,
        page.priceBySize ? page.size : undefined,
      ),
    seoTitle:
      page.seoTitle ?? (derived.length <= SUFFIX_ROOM ? derived : s.title),
    description: s.description ?? s.summary,
  };
  // the entry's own copy too: a placeholder there is as bad as one in the page copy (SPEC §7)
  assertNoPlaceholders({ entry: s, view }, s.slug);
  return view;
}

/**
 * "More:" (SPEC §3, §7): the item's own picks first, then the newest of the same kind, then the newest of the others.
 * `listed` is the visible, indexable showcases, newest first.
 */
export function relatedShowcases(
  s: LocalizedShowcase,
  listed: readonly LocalizedShowcase[],
  count = 2,
): LocalizedShowcase[] {
  const others = listed.filter((x) => x.slug !== s.slug);
  const kind = itemKind(s);
  const picks = (SHOWCASE_PAGES[s.slug]?.related ?? [])
    .map((slug) => others.find((x) => x.slug === slug))
    .filter((x): x is LocalizedShowcase => !!x);
  const ordered = [
    ...picks,
    ...others.filter((x) => itemKind(x) === kind),
    ...others,
  ];
  return [...new Map(ordered.map((x) => [x.slug, x])).values()].slice(0, count);
}
