import { z } from "zod";

/**
 * The /contact page's copy (owner's redesign handoff, 12-02: `.log/report/page - contact/content/contact.json`, spec
 * `SPEC.md` in the same folder), validated once here so the page, the form and the tests read one checked object.
 *
 * Client-safe: the form imports it, so nothing here reaches `siteConfig` (that would ship the env schema and the
 * dictionary to the browser). The facts the bundle left as `[placeholders]` live in `siteConfig` and the page passes
 * them in: the address, the booking link and LinkedIn. An unknown one is left out, never invented
 * (`.log/report/2026-12-02-contact-gaps.md`). The reply time is the owner's (12-02, round 4: "within a few hours") and
 * lives here, `replyTime`. A `[bracketed]` string left in this copy throws, so `next build` fails.
 */

// The whole stack, grouped (owner, 12-02 round 4): under 10 pills, Fabric first (owner's /about wording).
export const TOPICS = [
  "fabric",
  "powerbi",
  "custom-report",
  "data-engineering",
  "git-cicd",
  "automation",
  "ai-agent",
  "not-sure",
] as const;
export type Topic = (typeof TOPICS)[number];

export const BUDGETS = [
  "not-sure",
  "under-2k",
  "2k-5k",
  "5k-12k",
  "12k-plus",
  "subscription",
] as const;
export type Budget = (typeof BUDGETS)[number];

const text = z.string().trim().min(1);

const contentSchema = z
  .object({
    eyebrow: text,
    title: text,
    /** The lede, then `replySentence`. */
    intro: text,
    replySentence: text,
    /** "a few hours" (owner, 12-02): fills every `{replyTime}`, the page's and the visitor's email. */
    replyTime: text,
    /**
     * Each pill and the request template it puts in an empty message (`messageForTopic`). Not trimmed: the template's
     * lines end with "…" blanks the visitor fills in.
     */
    topics: z
      .array(
        z
          .object({
            value: z.enum(TOPICS),
            label: text,
            // One string per line, joined with line breaks: 2 to 4 lines.
            template: z
              .array(z.string().min(1))
              .min(2)
              .max(4)
              .transform((lines) => lines.join("\n")),
          })
          .strict(),
      )
      .length(TOPICS.length),
    budgets: z
      .array(z.object({ value: z.enum(BUDGETS), label: text }).strict())
      .length(BUDGETS.length),
    labels: z
      .object({
        topic: text,
        name: text,
        email: text,
        message: text,
        budget: text,
        optional: text,
        submit: text,
        sending: text,
        privacy: text,
        removeChip: text,
      })
      .strict(),
    placeholders: z.object({ name: text, email: text, message: text }).strict(),
    privacyNote: text,
    aside: z
      .object({
        otherWays: text,
        copy: text,
        copied: text,
        book: text,
        bookAction: text,
        linkedin: text,
        linkedinAction: text,
        next: text,
      })
      .strict(),
    /** The owner's flow (12-02, round 4); `{replyTime}` filled. */
    nextSteps: z.tuple([text, text, text, text]),
    /** The bold speed-and-quality block under the steps (owner's voice, 12-02). */
    promise: z.object({ lead: text, body: text }).strict(),
    sent: z
      .object({
        title: text,
        body: text,
        primaryLink: z.object({ label: text, href: text }).strict(),
        resetLabel: text,
      })
      .strict(),
    errors: z
      .object({
        email: text,
        message: text,
        messageTooLong: text,
        name: text,
        server: text,
        rateLimited: text,
      })
      .strict(),
    // Not trimmed: the message's trailing space puts the caret after "demo. ".
    prefill: z.object({ chip: text, message: z.string().min(1) }).strict(),
  })
  .strict();

export type ContactContent = z.infer<typeof contentSchema>;

const PLACEHOLDER = /\[[^\]]*\]/;

/** Every string in `value` that still holds a `[bracketed]` placeholder, as "path: text". */
export function findContactPlaceholders(
  value: unknown,
  path = "contact",
): string[] {
  if (typeof value === "string")
    return PLACEHOLDER.test(value) ? [`${path}: ${value}`] : [];
  if (Array.isArray(value))
    return value.flatMap((v, i) => findContactPlaceholders(v, `${path}[${i}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) =>
      findContactPlaceholders(v, `${path}.${k}`),
    );
  return [];
}

/** Validates the copy and refuses any placeholder left in it. Throws, so a bad edit stops `next build`. */
export function parseContactContent(raw: unknown): ContactContent {
  const left = findContactPlaceholders(raw);
  if (left.length > 0)
    throw new Error(
      `/contact content still has placeholders:\n  ${left.join("\n  ")}`,
    );
  return contentSchema.parse(raw);
}

export const CONTACT_SOURCE = {
  eyebrow: "Contact",
  title: "Let's talk about your data",
  intro:
    "The first call is free. Tell me what you report on today and where it hurts.",
  replySentence: "I reply within {replyTime}.",
  replyTime: "a few hours",
  topics: [
    {
      value: "fabric",
      label: "Microsoft Fabric",
      template: [
        "I need Microsoft Fabric for …",
        "Data sources: …",
        "What we use today: …",
        "Deadline: …",
      ],
    },
    {
      value: "powerbi",
      label: "Power BI report",
      template: [
        "I need a Power BI report for …",
        "Data sources: …",
        "Who uses it: …",
        "Deadline: …",
      ],
    },
    {
      value: "custom-report",
      label: "Custom web report",
      template: [
        "I need a custom web report for …",
        "Where it should live: …",
        "Data sources: …",
        "Deadline: …",
      ],
    },
    {
      value: "data-engineering",
      label: "Data engineering",
      template: [
        "I need a pipeline / warehouse for …",
        "Data sources: …",
        "Where the data should land: …",
        "How fresh it should be: …",
      ],
    },
    {
      value: "git-cicd",
      label: "Git & CI/CD",
      template: [
        "I want Git & CI/CD for our …",
        "How we deploy today: …",
        "Team size: …",
      ],
    },
    {
      value: "automation",
      label: "n8n automation",
      template: [
        "I want to automate …",
        "Apps involved: …",
        "How often it runs: …",
      ],
    },
    {
      value: "ai-agent",
      label: "AI agent & chat with data",
      template: [
        "I want an AI agent that …",
        "Data it should use: …",
        "Who asks the questions: …",
      ],
    },
    {
      value: "not-sure",
      label: "Not sure yet",
      template: [
        "Here's what I'm trying to fix: …",
        "What we use today: …",
        "Deadline: …",
      ],
    },
  ],
  budgets: [
    { value: "not-sure", label: "Not sure yet" },
    { value: "under-2k", label: "Under $2,000" },
    { value: "2k-5k", label: "$2,000–$5,000" },
    { value: "5k-12k", label: "$5,000–$12,000" },
    { value: "12k-plus", label: "$12,000+" },
    { value: "subscription", label: "Monthly subscription (from $1,500)" },
  ],
  labels: {
    topic: "What do you need?",
    name: "Name",
    email: "Email",
    message: "Message",
    budget: "Budget",
    optional: "(optional)",
    submit: "Send message",
    sending: "Sending…",
    privacy: "Privacy",
    removeChip: "Remove the case study reference",
  },
  placeholders: {
    name: "How should I address you?",
    email: "you@company.com",
    message:
      "Your data sources, the report or automation you have in mind, and any deadline.",
  },
  privacyNote: "I only use your email to reply.",
  aside: {
    otherWays: "Other ways",
    copy: "Copy",
    copied: "Copied",
    book: "Book a free 30-min call",
    bookAction: "Calendar ↗",
    linkedin: "LinkedIn",
    linkedinAction: "Message me ↗",
    next: "What happens next",
  },
  // The owner's four steps (12-02, round 4), grammar only.
  nextSteps: [
    "I reply within {replyTime}.",
    "We schedule a free call.",
    "I suggest a rough solution right away and give an estimated cost.",
    "If you agree, I start building right away.",
  ],
  // Facts: delivery times from the owner's /about pop-up (12-02), the pipeline from the /about "Git & CI/CD" point.
  promise: {
    lead: "Super speedy shipping, high-quality results.",
    body: "Small jobs from 6 hours, medium from 3 business days, complex from 1 business week, all versioned and deployed through a pipeline.",
  },
  sent: {
    title: "Thanks, your message is in my inbox",
    // The bundle's "A copy of your message is on its way" is not what the auto-reply does: it never repeats the
    // visitor's text (11-25 audit, `contact-email.ts`), so the page says what is true.
    body: "I'll reply to {email} within {replyTime}. A confirmation is on its way to you.",
    primaryLink: {
      label: "Browse the showcase while you wait →",
      href: "/work",
    },
    resetLabel: "Send another message",
  },
  errors: {
    email: "Enter a full email address so I can reply.",
    message: "Add a few words about what you need.",
    messageTooLong: "Keep it under 5,000 characters, or email me directly.",
    name: "Keep the name on one line, under 100 characters.",
    server:
      "Something went wrong, and your message wasn't sent. Try again, or email me at {email}.",
    rateLimited:
      "You've sent a few messages already. Please email me directly at {email}.",
  },
  prefill: {
    chip: "About: {title}",
    message: "I saw the {title} demo. ",
  },
};

export const contact: ContactContent = parseContactContent(CONTACT_SOURCE);

/** `{key}` → value. Unknown keys stay as written. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** A line with `{replyTime}` (and any other `vars`) filled. */
export function withReplyTime(
  template: string,
  vars: Record<string, string> = {},
): string {
  return fill(template, { ...vars, replyTime: contact.replyTime });
}

/**
 * The message body after a topic pill is pressed: the topic's request template when the body is empty or still exactly
 * a template (one this form put there), else `null`, keep it: the visitor's own words are never replaced.
 */
export function messageForTopic(current: string, topic: Topic): string | null {
  const next = contact.topics.find((t) => t.value === topic)?.template;
  if (next === undefined) return null;
  const untouched =
    current.trim() === "" || contact.topics.some((t) => t.template === current);
  return untouched && current !== next ? next : null;
}

export function topicLabel(topic: Topic | undefined): string | undefined {
  return contact.topics.find((t) => t.value === topic)?.label;
}

export function budgetLabel(budget: Budget | undefined): string | undefined {
  return contact.budgets.find((b) => b.value === budget)?.label;
}

/** A case study the form can name: its title, and the topic it preselects (if any). */
export type ContactShowcase = { title: string; topic?: Topic };
/** Showcase slug → what the form shows for `?from={slug}`; built from `lib/work.ts` (`lib/contact-showcases.ts`). */
export type ContactShowcaseMap = Readonly<Record<string, ContactShowcase>>;
