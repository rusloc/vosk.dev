import { z } from "zod";

/**
 * The home hero's node chain ("What I build", owner's design 12-06: `.log/report/landing node chart/`): one node per
 * service, a title, a sub-line and two detail lines typed out when the item is hovered or focused.
 *
 * Validated here once; the page (a Server Component) passes the parsed plain data to the client chart, which imports
 * only the type, so Zod stays out of the browser bundle.
 *
 * Exactly five items: each lines up with one of the five background bars of `components/home-backdrop.tsx`, and the
 * hovered item's bar is the one that lights up. Two detail lines at most: the open panel is 56 px tall and the lines
 * do not wrap.
 *
 * `/services` has no per-service anchors and the service pages are drafts (noindex, out of the hub), so every item
 * links to the plain /services page. Point an item at its own page once that page is out of draft.
 */

const text = z.string().trim().min(1);
/** A path on this site: one leading slash, not a protocol-relative `//host`. */
const sitePath = z.string().regex(/^\/(?!\/)\S*$/, "a site path like /x");

const itemSchema = z
  .object({
    /** A stable key, also the GA `content_id` of the click. */
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: text.max(24),
    sub: text.max(40),
    /**
     * Shown after a "› " marker the chart adds. 40 characters is the most that fits: the text column is 284 px (the
     * 400 px chart less its 116 px indent), and 42 characters of 11 px Geist Mono (6.6 px each) plus the 6 px caret
     * take 283.2 px. Measured 12-06 at 1024, 1280, 1366 and 1440 px.
     */
    lines: z.array(text.max(40)).min(1).max(2),
    href: sitePath,
  })
  .strict();

const chainSchema = z
  .object({
    label: text,
    items: z.array(itemSchema).length(5),
  })
  .strict();

export type HomeChain = z.infer<typeof chainSchema>;
export type HomeChainItem = z.infer<typeof itemSchema>;

/** The owner's copy, verbatim: design 12-06, every sub-line and detail line rewritten the same day (item 04 renamed
 * from "Semantics"; its id stays `semantics`, the GA `content_id`). */
export const homeChain: HomeChain = chainSchema.parse({
  label: "What I build",
  items: [
    {
      id: "bi-solutions",
      title: "BI Solutions",
      sub: "Power BI, Fabric & Open source",
      lines: [
        "a single report, a fix or a full system",
        "migrations, tuning, custom Fabric apps",
      ],
      href: "/services",
    },
    {
      id: "data-modeling",
      title: "Data modeling",
      sub: "Fast numbers people trust",
      lines: [
        "RLS, DAX, Power Query, KPI definitions",
        "fast, lean models, AI- and Copilot-ready",
      ],
      href: "/services",
    },
    {
      id: "data-pipelines",
      title: "Data pipelines",
      sub: "All your data in one place",
      lines: [
        "APIs, Excel, CRM, ERP, emails, cloud",
        "CI/CD, Git, warehouse & lakehouse",
      ],
      href: "/services",
    },
    {
      id: "semantics",
      title: "Metrics & semantics",
      sub: "One source of truth",
      lines: ["semantic layers, dbt, SQL marts", "ontologies & metric stores"],
      href: "/services",
    },
    {
      id: "ai-automation",
      title: "AI & automation",
      sub: "Less manual work, answers on demand",
      lines: [
        "MS Foundry, custom AI agents",
        "n8n, chat-with-data, routines automation",
      ],
      href: "/services",
    },
  ],
});
