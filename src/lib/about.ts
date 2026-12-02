import { z } from "zod";
import { siteConfig } from "./site";

/**
 * The /about page's content (owner-approved redesign, 12-02; spec in `.log/report/page - about/SPEC.md`), validated
 * here once so the page, the Experience pop-up and the JSON-LD read one checked object.
 *
 * Only real facts. The owner's gaps (experience years / roles / lines, years in BI, languages, the review cadence, a
 * photo, badges) are left out, not invented: the optional fields below render nothing when absent, and the list of what
 * is missing is `.log/report/2026-12-02-about-gaps.md`. Profile URLs, the DP-600 link and the client logos come from
 * `siteConfig`, the one place they are kept.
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
    intro: text,
    /** Whether the hero shows `availableLabel`. */
    available: z.boolean(),
    availableLabel: text,
    photo: z
      .object({
        src: sitePath,
        alt: text,
        width: z.number().int().min(600),
        height: z.number().int().min(600),
      })
      .strict(),
    /** Exactly four text links under the intro. */
    services: z
      .array(z.object({ label: text, href: sitePath, kind: text }).strict())
      .length(4),
    /** Email, LinkedIn, GitHub. No Upwork, no location (spec §3). */
    contacts: z
      .array(
        z
          .object({
            label: text,
            href: text,
            kind: z.enum(["email", "linkedin", "github"]),
          })
          .strict(),
      )
      .min(1),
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
    /** The pop-up's timeline. Only `company` is required: the rest renders when the owner supplies it. */
    experience: z
      .array(
        z
          .object({
            years: text.optional(),
            role: text.optional(),
            company: text,
            line: text.optional(),
          })
          .strict(),
      )
      .min(1),
    howWeWork: z
      .array(z.object({ title: text, text: text.optional() }).strict())
      .length(4),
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

const ABOUT_SOURCE = {
  updated: "2026-12-02",
  name: author.name,
  role: "Power BI & Microsoft Fabric consultant, data engineer",
  intro:
    "I build Power BI and Fabric reports, the data models and pipelines under them, plus n8n automations and AI chats that answer straight from your data.",
  available: true,
  availableLabel: "Available for new projects",
  photo: {
    // MOCK (owner, 12-02: "mock the missing assets, I'll provide later"): a monogram tile, no face. Swap the file and
    // this path for the real square photo (WebP, at least 600 x 600).
    src: "/images/about/kirill-photo-mock.webp",
    alt: "Kirill Vosk, Power BI and Microsoft Fabric consultant",
    width: 600,
    height: 600,
  },
  // The spec links each to `/work?kind=…`; /work has no kind filter, so they go to the pages that exist.
  services: [
    { label: "Power BI & Fabric reports", href: "/work", kind: "powerbi" },
    { label: "Data engineering", href: "/services", kind: "data-engineering" },
    { label: "n8n automations", href: "/work", kind: "automation" },
    { label: "AI chats over your data", href: "/work", kind: "ai-chat" },
  ],
  contacts: [
    { label: contactEmail, href: `mailto:${contactEmail}`, kind: "email" },
    ...(social.linkedin
      ? [{ label: "LinkedIn", href: social.linkedin, kind: "linkedin" }]
      : []),
    ...(social.github
      ? [{ label: "GitHub", href: social.github, kind: "github" }]
      : []),
  ],
  // Most recognisable first (spec §4); each opens the company's site, as on the old page (owner, 11-27).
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
  experience: [
    { role: "Independent consultant", company: "VOSK" },
    ...clients.map((c) => ({ company: c.name })),
  ],
  howWeWork: [
    {
      title: "Free first call",
      text: "We look at your data and tools; I say what's possible.",
    },
    {
      title: "Fixed scope or subscription",
      text: "A fixed-price project, or monthly hours from $1,500.",
    },
    { title: "Build and review" },
    {
      title: "Handover",
      text: "Documentation and handover, so your team can run it.",
    },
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

/** True while the photo is the stand-in tile: no `image` in the JSON-LD for it. */
export const aboutPhotoIsMock = about.photo.src.includes("mock");

/** On-page capacity (spec §4, §5): 16 logos, 8 certifications. */
export const CLIENTS_ON_PAGE = 16;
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
