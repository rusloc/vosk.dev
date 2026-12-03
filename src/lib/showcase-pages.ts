import { z } from "zod";
import { DELIVERY, PRICE, type Size } from "./pricing";

/**
 * The showcase item page's own copy (owner-approved redesign, 12-02; handoff bundle `.log/report/page - showcase/`):
 * everything the page shows beyond the entry in `lib/work.ts` (title, summary, client, details, data). Keyed by slug.
 * English only, as the site. Validated when this module loads: `.strict()` rejects a field the page does not render,
 * and any `[bracketed]` text is an unfilled placeholder that must never ship (SPEC §7): it fails the production build
 * (and `pnpm test`), and logs in dev.
 *
 * Facts only from the owner or the existing copy. A field the owner has not supplied yet (the challenge, results, time
 * to build, Power BI page keys, screenshots) is left out, and the page renders without it: the list of gaps is
 * `.log/report/2026-12-02-showcase-gaps.md`.
 */

const text = z.string().trim().min(1);

const pageSchema = z
  .object({
    /** One sentence under the H1; default: the entry's `summary`. */
    lede: text.optional(),
    /**
     * The page's three bullets, when the entry's `details` would repeat the lede (the two fixture items); default:
     * `details`. `**…**` marks bold.
     */
    about: z.array(text).length(3).optional(),
    /** Up to two chips after the kind chip (industry, client size). */
    chips: z.array(text).max(2).optional(),
    /** The "Stack" row of At a glance, and the case study's pipeline unless `pipeline` is given. */
    stack: z.array(text).min(1).max(5),
    /** The case study's chips in order; the one naming the item's format is drawn dark. */
    pipeline: z.array(text).max(6).optional(),
    /**
     * What the item took to build (owner, 12-02, round 4): its At a glance "Cost" and "Speed" rows. Small: one
     * workflow or page set; medium: a report with its data model (or a pipeline with checks); large: a model, several
     * pages and an AI chat or an agent pipeline. The owner confirms the picks.
     */
    size: z.enum(["small", "medium", "large"]).optional(),
    /**
     * An n8n demo priced by its `size` like a report, not at the automation floor (owner, 12-03: Office cost is a
     * pipeline with its data model and a report). Its "Cost" row and its cost FAQ answer follow. Needs `size`.
     */
    priceBySize: z.literal(true).optional(),
    /** At a glance rows after Format, Client, Stack, Cost and Speed (Demo limits, Time to build). */
    glance: z
      .array(z.object({ label: text, value: text }).strict())
      .max(3)
      .optional(),
    /** The demo's "today", e.g. "15 November 2026": in the data note. */
    todayNote: text.optional(),
    /** The launcher's 16:9 image (≥ 960×540). Absent: the kind's mock image. */
    screenshot: z
      .object({
        src: z.string().startsWith("/images/"),
        alt: text,
        pages: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
    /** Power BI report tabs: `key` is the report's pageName. */
    reportPages: z
      .array(z.object({ label: text, key: text }).strict())
      .max(8)
      .optional(),
    /**
     * An n8n demo's three test steps, at the top of its #workflow pop-up (the page's Try-it strip went on 12-02);
     * `{email}` becomes the demo address, `**…**` bold. A step with `action: "chat"` opens the chat. Other kinds have
     * none, nor does an entry whose test is the page's icon line (`test.flow` in lib/work.ts: Office cost, 12-03).
     */
    tryIt: z
      .array(
        z.union([text, z.object({ text, action: z.enum(["chat"]) }).strict()]),
      )
      .length(3)
      .optional(),
    /** The workflow dialog's step cards (automation). */
    workflowSteps: z
      .array(
        z
          .object({
            tag: text,
            title: text,
            text,
            emphasis: z.enum(["ai", "final"]).optional(),
          })
          .strict(),
      )
      .min(3)
      .max(6)
      .optional(),
    /** The chat dialog's limits line. */
    chatLimits: text.optional(),
    caseStudy: z
      .object({
        challenge: text.optional(),
        howBuilt: text.optional(),
        results: z
          .array(z.object({ value: text, label: text }).strict())
          .max(3)
          .optional(),
      })
      .strict()
      .optional(),
    /** 2–4 questions; default by kind. Also the FAQPage JSON-LD. */
    faq: z
      .array(z.object({ q: text, a: text }).strict())
      .min(2)
      .max(4)
      .optional(),
    /** Two slugs for "More:"; the rest is filled by SPEC §7 (same kind first, then newest). */
    related: z.array(text).max(2).optional(),
    /** A `<title>` (without the " | Kirill Vosk" suffix) when the derived one runs past 60 characters. */
    seoTitle: text.max(46).optional(),
  })
  .strict();

export type ShowcasePage = z.infer<typeof pageSchema>;

/** The FAQ answer on price (and the FAQPage JSON-LD's), built from `lib/pricing.ts` like the /services tiers. */
const COST = `Projects start from ${PRICE.small.figure} (small), ${PRICE.medium.figure} (medium) and ${PRICE.large.figure} (large); automations from ${PRICE.automation.figure}; monthly support from ${PRICE.supportSmall.figure}.`;

const RAW: Record<string, unknown> = {
  "pnl-suite": {
    size: "large",
    lede: "Budget vs actual P&L for a two-company group, a consumer goods maker and an e-commerce SaaS, in one report.",
    chips: ["Finance · P&L"],
    about: [
      "Every P&L line against budget, latest estimate or last year, with KPIs and variances.",
      "Revenue and profit bridges, profitability by region and category.",
      "Under the hood: **PostgreSQL** fed by ETL, and an **AI chat** that answers only from the report's numbers.",
    ],
    stack: ["PostgreSQL", "ETL", "AI chat"],
    pipeline: ["Source systems", "ETL", "PostgreSQL", "Web report", "AI chat"],
    todayNote: "15 November 2026",
    caseStudy: {
      howBuilt:
        "A PostgreSQL backend fed by ETL holds the figures; the AI chat answers only from the report's numbers.",
      results: [
        { value: "63", label: "known answers the AI chat was checked against" },
      ],
    },
    related: ["executive-dashboard", "freight-sales-report"],
  },
  "ceo-digest": {
    size: "large",
    lede: "A manager asks about marketing, cash flow or clients in plain words and gets the figures in the chat, or as a report by email.",
    // the fixture's "AI chat" chip is in the kind chip ("n8n automation + AI chat")
    chips: ["SaaS · 50–200 staff"],
    about: [
      "Weekly MRR, marketing spend and clicks, cash, receivables and payables, down to each customer and invoice.",
      "No text-to-SQL: the LLM only calls a closed set of **PostgreSQL functions**, which nearly removes hallucinations.",
      "An **n8n workflow** builds the report and emails it in a minute or two.",
    ],
    stack: ["n8n", "LLM", "PostgreSQL"],
    pipeline: ["Chat", "LLM agent", "PostgreSQL functions", "n8n", "Email"],
    glance: [{ label: "Demo limits", value: "2 emails/day, 3 per address" }],
    todayNote: "15 November 2026",
    tryIt: [
      { text: "Ask the chat a question", action: "chat" },
      "Say **Email me this**",
      "Report arrives from {email}",
    ],
    workflowSteps: [
      {
        tag: "1 · Trigger",
        title: "Chat message",
        text: "Question in plain words from the site chat.",
      },
      {
        tag: "2 · AI agent",
        title: "LLM picks a function",
        text: "Only from a closed list. No free-form SQL.",
        emphasis: "ai",
      },
      {
        tag: "3 · Data",
        title: "PostgreSQL functions",
        text: "MRR, marketing, cash, receivables, payables.",
      },
      {
        tag: "4 · Report",
        title: "Build the report",
        text: "Figures for the period the user confirmed.",
      },
      {
        tag: "5 · Send",
        title: "Email",
        text: "From n8n.opc@gmail.com in a minute or two.",
        emphasis: "final",
      },
    ],
    chatLimits: "2 emails a day per visitor, 3 per address",
    caseStudy: {
      howBuilt:
        "The LLM can only call a closed set of PostgreSQL functions, each tested on its own, which nearly removes hallucinated figures.",
      results: [{ value: "1–2 min", label: "from request to emailed report" }],
    },
    faq: [
      {
        q: "Can it run on my company's data?",
        a: "Yes. The first call is free.",
      },
      { q: "What does a build like this cost?", a: COST },
    ],
    related: ["inbox-to-sheet-ai", "invoice-pdf-parser"],
    seoTitle: "Company data chat with email reports — n8n",
  },
  "inbox-to-sheet-ai": {
    size: "small",
    pipeline: ["Gmail", "n8n", "LLM", "Google Sheets"],
    chips: ["Shared inbox"],
    stack: ["n8n", "LLM", "Gmail", "Google Sheets"],
    glance: [{ label: "Demo limits", value: "10 emails/day per sender" }],
    tryIt: [
      "Email {email} a request with a date",
      "A reply brings your row and the sheet link",
      "The sheet is public: send nothing private",
    ],
    workflowSteps: [
      {
        tag: "1 · Trigger",
        title: "Email arrives",
        text: "Each new email to the demo inbox starts a run.",
      },
      {
        tag: "2 · Prepare",
        title: "Parse and mask",
        text: "Addresses are masked before the row is built.",
      },
      {
        tag: "3 · AI",
        title: "Topic and deadline",
        text: "An LLM picks out the topic and turns the deadline into a date.",
        emphasis: "ai",
      },
      {
        tag: "4 · Data",
        title: "Row in Google Sheets",
        text: "The newest 10 rows stay in the public sheet.",
      },
      {
        tag: "5 · Reply",
        title: "Reply with the link",
        text: "The sender gets the row and the sheet link, capped per sender.",
        emphasis: "final",
      },
    ],
  },
  "invoice-pdf-parser": {
    size: "medium",
    pipeline: ["Gmail", "n8n", "PDF text", "LLM", "Google Sheets"],
    chips: ["Accounts payable"],
    stack: ["n8n", "LLM", "Gmail", "Google Sheets"],
    glance: [{ label: "Demo limits", value: "3 PDFs, 5 MB, 10 emails/day" }],
    tryIt: [
      "Download a sample invoice",
      "Email it to {email}",
      "A reply brings what was read",
    ],
    workflowSteps: [
      {
        tag: "1 · Trigger",
        title: "Email with a PDF",
        text: "Up to 3 attachments, 5 MB in all.",
      },
      {
        tag: "2 · Read",
        title: "PDF to text",
        text: "A scanned PDF with no text is reported, not guessed.",
      },
      {
        tag: "3 · AI",
        title: "Extract the fields",
        text: "Vendor, number, dates, currency, totals and line items.",
        emphasis: "ai",
      },
      {
        tag: "4 · Check",
        title: "Check the totals",
        text: "Lines against the subtotal, subtotal plus tax against the total.",
      },
      {
        tag: "5 · Reply",
        title: "Row and reply",
        text: "The invoice lands in the sheet; the reply shows what was read.",
        emphasis: "final",
      },
    ],
  },
  "office-cost": {
    // a pipeline with checks, its data model and a report (the schema's "medium"), priced as one (owner, 12-03)
    size: "medium",
    priceBySize: true,
    pipeline: [
      "Excel by email",
      "n8n",
      "PostgreSQL",
      "Master Excel",
      "Web report",
    ],
    chips: ["Operations · stock"],
    stack: ["n8n", "PostgreSQL", "Excel", "Custom JS"],
    glance: [{ label: "Demo limits", value: "5 files/day per sender" }],
    workflowSteps: [
      {
        tag: "1 · Trigger",
        title: "Email with a count",
        text: "An office sends its month-end Excel count as an attachment.",
      },
      {
        tag: "2 · Check",
        title: "Layout and values",
        text: "The office code, the month and every count cell are checked.",
      },
      {
        tag: "3 · Reply",
        title: "Rejected file",
        text: "The reply names the sheet, the cell and the problem.",
      },
      {
        tag: "4 · Data",
        title: "Load and reconcile",
        text: "Accepted counts go to PostgreSQL, against the CRM book stock.",
      },
      {
        tag: "5 · Report",
        title: "One registry",
        text: "The office gets its gaps; head office the master Excel.",
        emphasis: "final",
      },
    ],
    related: ["invoice-pdf-parser", "cash-flow-demo"],
  },
  "supplier-inbox": {
    size: "large",
    pipeline: [
      "Emails and PDFs",
      "Content Understanding",
      "Foundry agents",
      "Case record",
    ],
    chips: ["Purchasing"],
    stack: [
      "Microsoft Foundry",
      "gpt-5.4",
      "Content Understanding",
      "File search",
    ],
  },
  "cash-flow-demo": {
    size: "medium",
    pipeline: [
      "QuickBooks Online data",
      "PostgreSQL",
      "Web report",
      "Power BI",
    ],
    chips: ["Finance · cash flow"],
    stack: ["PostgreSQL", "Custom JS", "Power BI"],
  },
  "freight-sales-report": {
    size: "medium",
    pipeline: ["Client data", "Microsoft Fabric", "Power BI", "Web report"],
    chips: ["Logistics · sales"],
    stack: ["Power BI", "Microsoft Fabric", "Custom JS"],
  },
  "executive-dashboard": {
    size: "large",
    pipeline: ["ETL", "Parquet", "Web report", "Power BI"],
    chips: ["Retail · KPIs"],
    stack: ["Parquet", "Custom JS", "Power BI"],
  },
  "online-sales-report": {
    size: "large",
    pipeline: ["ETL", "PostgreSQL", "Power BI", "Web report", "AI chat"],
    chips: ["Lending · sales"],
    stack: ["PostgreSQL", "Power BI", "AI chat"],
  },
  "marketing-acquisition-dashboard": {
    size: "large",
    pipeline: ["ETL", "PostgreSQL", "Power BI", "Web report", "AI chat"],
    chips: ["SaaS · marketing"],
    stack: ["PostgreSQL", "Power BI", "AI chat"],
  },
  "mining-time-utilization": {
    size: "large",
    pipeline: ["ETL", "PostgreSQL", "Power BI", "Web report", "AI chat"],
    chips: ["Mining · operations"],
    stack: ["PostgreSQL", "Power BI", "AI chat"],
  },
  "finance-pl-overview": {
    size: "medium",
    pipeline: ["ETL", "PostgreSQL", "Apache Superset"],
    chips: ["Finance · P&L"],
    stack: ["PostgreSQL", "Apache Superset"],
  },
  "online-sales-cube": {
    size: "medium",
    pipeline: ["PostgreSQL", "Cube", "Web report"],
    chips: ["E-commerce · sales"],
    stack: ["PostgreSQL", "Cube", "Charts on this site"],
  },
};

/**
 * The At a glance "Cost" and "Speed" values (owner, 12-02: round 4 "Estimated cost & delivery", split in round 5), from
 * `lib/pricing.ts`, the same floors as the /services tiers: the price by size, and one price for every AI / n8n
 * automation (a `work.ts` entry with `platform: "automation"`) whatever its size, unless its page copy says
 * `priceBySize` (the caller then passes `automation: false`); the delivery time by size.
 */
export function estimate(
  size: Size,
  automation: boolean,
): { cost: string; speed: string } {
  return {
    cost: PRICE[automation ? "automation" : size].label,
    speed: DELIVERY[size],
  };
}

/** Default FAQ (SPEC §6): the questions every item answers, by what it is. */
export function defaultFaq(
  kind: "report" | "automation",
  twoFormats: boolean,
  /** An automation priced by its size (`priceBySize`): the cost answer leads with that floor. */
  pricedAs?: Size,
) {
  return kind === "report"
    ? [
        {
          q: "Can you build this on my data?",
          a: "Yes. The first call is free.",
        },
        { q: "What does a report like this cost?", a: COST },
        ...(twoFormats
          ? [
              {
                q: "Power BI or web report: which do I need?",
                a: "Power BI if your team works in Microsoft 365 or Fabric; a web report if viewers shouldn't need Power BI licences.",
              },
            ]
          : []),
      ]
    : [
        {
          q: "Can it run on my company's data?",
          a: "Yes. The first call is free.",
        },
        {
          q: "What does a build like this cost?",
          a: pricedAs
            ? `A build like this is a ${pricedAs} project: ${PRICE[pricedAs].label}. ${COST}`
            : COST,
        },
      ];
}

/** `[anything]`: an owner placeholder from the handoff bundle. Markdown links are not used in this copy. */
const PLACEHOLDER = /\[[^\]]*\]/;

/** Every string in `value` that still holds a `[placeholder]`, with its path. */
export function findPlaceholders(value: unknown, path = ""): string[] {
  if (typeof value === "string")
    return PLACEHOLDER.test(value) ? [`${path}: ${value}`] : [];
  if (Array.isArray(value))
    return value.flatMap((v, i) => findPlaceholders(v, `${path}[${i}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) =>
      findPlaceholders(v, path ? `${path}.${k}` : k),
    );
  return [];
}

/** Fails a production build (and the tests); logs in dev, so a draft can be looked at. */
export function assertNoPlaceholders(value: unknown, where: string): void {
  const found = findPlaceholders(value, where);
  if (found.length === 0) return;
  const message = `Unfilled [placeholder] in showcase content:\n${found.join("\n")}`;
  if (process.env.NODE_ENV === "development") console.error(message);
  else throw new Error(message);
}

export const SHOWCASE_PAGES: Readonly<Record<string, ShowcasePage>> =
  Object.fromEntries(
    Object.entries(RAW).map(([slug, raw]) => [slug, pageSchema.parse(raw)]),
  );
for (const [slug, page] of Object.entries(SHOWCASE_PAGES))
  if (page.priceBySize && !page.size)
    throw new Error(`showcase-pages.ts: ${slug} has priceBySize but no size`);
assertNoPlaceholders(SHOWCASE_PAGES, "SHOWCASE_PAGES");
