import { z } from "zod";
import { siteConfig } from "./site";

/**
 * The /about page's content (owner-approved redesign, 12-02, second round the same day; spec in
 * `.log/report/page - about/SPEC.md`), validated here once so the page, the "Let's work together" pop-up and the
 * JSON-LD read one checked object.
 *
 * Only real facts. The owner's gaps (languages, badges, the YouTube channel) are left out, not invented:
 * the optional fields below render nothing when absent, and the list of what is missing is
 * `.log/report/2026-12-02-about-gaps.md`. Profile URLs, the DP-600 link and the client logos come from `siteConfig`, the
 * one place they are kept.
 *
 * A `[bracketed]` placeholder anywhere in the content fails the build (spec §12): `parseAbout` throws, and the page
 * evaluates this module while it is prerendered. `about.test.ts` checks the same in `pnpm test`.
 */

const text = z.string().trim().min(1);
/** A path on this site: one leading slash, not a protocol-relative `//host`. */
const sitePath = z.string().regex(/^\/(?!\/)\S*$/, "a site path like /x");
const isoDate = z.iso.date();

const aboutSchema = z
  .object({
    /** The day this content last changed: the ProfilePage's `dateModified` and the sitemap's lastmod for /about. */
    updated: isoDate,
    name: text,
    role: text,
    /** The owner's body copy (12-02, round 3): seven short paragraphs, each opening with a bold lead. */
    intro: z.array(z.object({ lead: text, text: text }).strict()).length(7),
    /** The selfie (square WebP), the avatar the hover glitch ends on (same size), and a JPEG for the share card
     * (Satori does not read WebP). */
    photo: z
      .object({
        src: sitePath,
        alt: text,
        width: z.number().int().min(600),
        height: z.number().int().min(600),
        avatar: sitePath,
        og: sitePath,
      })
      .strict(),
    /** Exactly four text links under the intro. */
    services: z
      .array(z.object({ label: text, href: sitePath, kind: text }).strict())
      .length(4),
    /** The profiles under the photo (LinkedIn, GitHub, YouTube once set) and the email, which the page shows under
     * Contact now (click to copy, owner 12-02). No Upwork, no location. */
    contacts: z
      .array(
        z
          .object({
            label: text,
            href: text,
            kind: z.enum(["email", "linkedin", "github", "youtube"]),
          })
          .strict(),
      )
      .min(1),
    /** The owner's YouTube channel, linked from the avatar. Absent: the glitch still ends on the avatar, no link. */
    youtube: z.url().optional(),
    clients: z
      .array(
        z
          .object({
            name: text,
            logo: sitePath,
            width: z.number().int().positive(),
            height: z.number().int().positive(),
            /** Small print in the logo: drawn a step taller. */
            tall: z.boolean().optional(),
            href: z.url().optional(),
          })
          .strict(),
      )
      .min(1),
    certifications: z
      .array(
        z
          .object({
            name: text,
            code: text.optional(),
            issuer: text,
            verifyUrl: z.url(),
            badge: sitePath.optional(),
            issued: isoDate.optional(),
          })
          .strict(),
      )
      .min(1),
    /** The pop-up's stages, each with a comment. */
    howWeWork: z
      .array(z.object({ title: text, text: text }).strict())
      .length(4),
    /** The pop-up's timing note (the owner's figures, 12-02). */
    timing: z.array(z.object({ label: text, value: text }).strict()).min(1),
    tools: z.array(text).min(1),
    yearsInBI: text.optional(),
    languages: z.array(text).min(1).optional(),
    knowsAbout: z.array(text).min(1),
    seo: z.object({ title: text, description: text }).strict(),
  })
  .strict();

export type About = z.infer<typeof aboutSchema>;

const PLACEHOLDER = /\[[^\]]*\]/;

/** Every string in `value` that still holds a `[bracketed]` placeholder, as "path: text". */
export function findPlaceholders(value: unknown, path = "about"): string[] {
  if (typeof value === "string")
    return PLACEHOLDER.test(value) ? [`${path}: ${value}`] : [];
  if (Array.isArray(value))
    return value.flatMap((v, i) => findPlaceholders(v, `${path}[${i}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) =>
      findPlaceholders(v, `${path}.${k}`),
    );
  return [];
}

/** Validates the content and refuses any placeholder left in it. Throws, so a bad edit stops `next build`. */
export function parseAbout(raw: unknown): About {
  const left = findPlaceholders(raw);
  if (left.length > 0)
    throw new Error(
      `/about content still has placeholders:\n  ${left.join("\n  ")}`,
    );
  return aboutSchema.parse(raw);
}

const { social, clients, dp600Url, contactEmail, author } = siteConfig;
/** `siteConfig.social.youtube`: the YouTube root until the owner gives the channel URL (12-02). */
const youtube: string = social.youtube;

const ABOUT_SOURCE = {
  updated: "2026-12-02",
  name: author.name,
  // The owner's subtitle and body, verbatim (12-02, round 3).
  role: "Microsoft Fabric & Power BI consultant, data engineer, AI agents & n8n automations",
  intro: [
    {
      lead: "8+ years across industries.",
      text: "Online stores and sellers, mining and heavy industry, finance, logistics: I've been reviewing and building data and BI platforms, with AI agents and a chat-with-your-data layer on top.",
    },
    {
      lead: "Microsoft Fabric & Power BI.",
      text: "Pipelines, models and reports, built or audited.",
    },
    {
      lead: "Warehouses & lakehouses.",
      text: "Cloud or self-hosted, depending on where your data is allowed to live.",
    },
    {
      lead: "Git & CI/CD.",
      text: "Every solution is versioned and deployed through a pipeline. Nothing is edited by hand in production.",
    },
    {
      lead: "Semantic layers & ontologies.",
      text: "dbt-style models and business definitions, so the AI answers from your data instead of guessing.",
    },
    {
      lead: "AI agents & chat with data.",
      text: "Ask a question in plain language, get an answer grounded in your own numbers.",
    },
    {
      lead: "n8n automation for SMEs.",
      text: "Flows and tools that cut the routine work quietly eating your budget.",
    },
  ],
  photo: {
    // The owner's photos (12-02), cropped square from the PNGs kept in `.log/report/page - about/assets/`.
    src: "/images/about/kirill.webp",
    alt: "Kirill Vosk, Power BI and Microsoft Fabric consultant",
    width: 1000,
    height: 1000,
    avatar: "/images/about/kirill-avatar.webp",
    og: "/images/about/kirill-og.jpg",
  },
  // The spec links each to `/work?kind=…`; /work has no kind filter, so they go to the pages that exist.
  services: [
    { label: "Power BI & Fabric reports", href: "/work", kind: "powerbi" },
    { label: "Data engineering", href: "/services", kind: "data-engineering" },
    { label: "n8n automations", href: "/work", kind: "automation" },
    { label: "AI chats over your data", href: "/work", kind: "ai-chat" },
  ],
  contacts: [
    ...(social.linkedin
      ? [{ label: "LinkedIn", href: social.linkedin, kind: "linkedin" }]
      : []),
    ...(social.github
      ? [{ label: "GitHub", href: social.github, kind: "github" }]
      : []),
    ...(youtube ? [{ label: "YouTube", href: youtube, kind: "youtube" }] : []),
    { label: contactEmail, href: `mailto:${contactEmail}`, kind: "email" },
  ],
  ...(youtube ? { youtube } : {}),
  // In the owner's order (12-02, `siteConfig.clients`); each opens the company's site, as on the old page (11-27).
  clients: clients.map((c) => ({
    name: c.name,
    logo: c.logo,
    width: c.width,
    height: c.height,
    ...("tall" in c ? { tall: c.tall } : {}),
    href: c.url,
  })),
  certifications: [
    {
      name: "Fabric Analytics Engineer Associate",
      code: "DP-600",
      issuer: "Microsoft",
      verifyUrl: dp600Url,
    },
  ],
  // The owner's four stages (12-02). The comments are process copy that promises nothing the site does not already say
  // (a free first consultation, a fixed-scope project or monthly hours, documentation and handover).
  howWeWork: [
    {
      title: "You state the problem",
      text: "Tell me what's slow, missing or done by hand. A message or a free first call is enough to start.",
    },
    {
      title: "I assess it and offer a solution",
      text: "I look at your data and tools and come back with the option that costs the least and ships the fastest: a fixed-scope project or monthly hours.",
    },
    {
      title: "You review",
      text: "You check the plan and the price, ask questions and change what doesn't fit. Work starts when you agree.",
    },
    {
      title: "I build and deliver",
      text: "I build it on your data, show progress as I go and hand it over with documentation, so your team can run it.",
    },
  ],
  // The owner's figures (12-02).
  timing: [
    { label: "Complex solutions", value: "from 1 business week" },
    { label: "Medium complexity", value: "from 3 business days" },
    { label: "Urgent delivery", value: "from 6 hours" },
  ],
  tools: [
    "Microsoft Fabric",
    "Power BI",
    "DAX",
    "MS SQL",
    "PostgreSQL",
    "dbt",
    "ETL / ELT",
    "n8n",
    "AI agents",
    "Semantic layers",
    "Ontologies",
  ],
  // The owner's "8+ years" (12-02, round 3): the pop-up's "Also" block.
  yearsInBI: "8+",
  knowsAbout: [
    "Power BI",
    "Microsoft Fabric",
    "DAX",
    "SQL",
    "PostgreSQL",
    "dbt",
    "ETL",
    "ELT",
    "n8n",
    "AI agents",
    "Semantic layers",
    "Ontologies",
    "Data engineering",
  ],
  seo: {
    title: `${author.name} — Power BI & Microsoft Fabric Consultant | VOSK`,
    description:
      "Power BI, Microsoft Fabric and data engineering consultant (DP-600). Reports, data models, pipelines, n8n automations and AI chats built on your data.",
  },
};

export const about: About = parseAbout(ABOUT_SOURCE);

/** On-page capacity (spec §5): 8 certifications, the rest in the pop-up. Every client logo shows (the pop-up has no
 * client list since 12-02); past 8 they wrap to a second row. */
export const CERTS_ON_PAGE = 8;

/**
 * What fits on the page: all of `items` when they fit, otherwise the first `cap - 1` and the count of the rest, which a
 * "+N more" cell in the last slot opens in the pop-up.
 */
export function fitOnPage<T>(
  items: readonly T[],
  cap: number,
): { shown: readonly T[]; more: number } {
  if (items.length <= cap) return { shown: items, more: 0 };
  return { shown: items.slice(0, cap - 1), more: items.length - (cap - 1) };
}
