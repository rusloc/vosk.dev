import { z } from "zod";
import { BUDGETS, BUDGET_BANDS, DELIVERY, type Budget } from "./pricing";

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

// The whole stack, grouped (owner, 12-02 round 4): under 10 pills, Fabric first (owner's /about wording); "Other" last
// (round 5).
export const TOPICS = [
  "fabric",
  "powerbi",
  "custom-report",
  "data-engineering",
  "git-cicd",
  "automation",
  "ai-agent",
  "not-sure",
  "other",
] as const;
export type Topic = (typeof TOPICS)[number];

// The budget bands are built from the project floors in `lib/pricing.ts` (owner, 12-02), so they move with a re-price.
export { BUDGETS, type Budget };

const text = z.string().trim().min(1);
/** An auto text: one `{me}` slot for the visitor's name. */
const autoTemplate = z
  .string()
  .min(1)
  .max(300)
  .refine((t) => t.split("{me}").length === 2, "needs one {me}");
/** How the visitor introduces themselves in it: "{name} here. ", "this is {name}. ". */
const meTemplate = z
  .string()
  .min(1)
  .refine((t) => t.split("{name}").length === 2, "needs one {name}");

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
     * Each pill and the message it puts in an empty body (`messageForTopic`): a whole message, sendable with only an
     * email (owner, 12-02, round 5), worded for that topic, none on a shared pattern (round 6). `{me}` is where the
     * visitor's name goes: `me` with `{name}` filled when the Name field is not blank, nothing when it is
     * (`topicMessage`). `needsText`: the template only opens a sentence ("Other"), so alone it counts as an empty
     * message (`isBareTemplate`). Not trimmed: that one ends with a space for the caret.
     */
    topics: z
      .array(
        z
          .object({
            value: z.enum(TOPICS),
            label: text,
            template: autoTemplate,
            me: meTemplate,
            needsText: z.literal(true).optional(),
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
        /** The "Other" opening sent with nothing after it (round 5). */
        messageOther: text,
        name: text,
        server: text,
        rateLimited: text,
      })
      .strict(),
    // A whole message too (round 5), sendable with only an email; `{me}` as in the topics (round 6).
    prefill: z
      .object({ chip: text, message: autoTemplate, me: meTemplate })
      .strict(),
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
  // Each template is a whole message the visitor can send with only their email (owner, 12-02, round 5: "minimum
  // friction and typing"). Round 6 (owner): more detailed and specific to the pill, no two on the same pattern, and the
  // visitor's name in it when they gave one. Every greeting is followed by `{me}` and a sentence that starts with "I",
  // so it reads right with or without the name; each greeting + `me` pair is used once. "Other" alone opens a sentence
  // for their own words.
  topics: [
    {
      value: "fabric",
      label: "Microsoft Fabric",
      template:
        "Hi Kirill, {me}I'd like to move our reporting onto Microsoft Fabric, with the data in one lakehouse and the reports built on top of it. What would that take, and where would you start?",
      me: "{name} here. ",
    },
    {
      value: "powerbi",
      label: "Power BI report",
      template:
        "Hello Kirill, {me}I need a Power BI report on our own numbers: the key metrics on one page, with filters to dig into the details. Could you give me a rough estimate after a short call?",
      me: "this is {name}. ",
    },
    {
      value: "custom-report",
      label: "Custom web report",
      template:
        "Hey Kirill, {me}I'm after a custom web report: our data on a page that opens in any browser and looks the way we want. Is that something you'd build, and what would you need from us?",
      me: "it's {name}. ",
    },
    {
      value: "data-engineering",
      label: "Data engineering",
      template:
        "Hi Kirill, {me}I need a pipeline that pulls our data into one warehouse and refreshes it on a schedule, so the reports always show fresh numbers. Which details should I send you before we talk?",
      me: "my name is {name}. ",
    },
    {
      value: "git-cicd",
      label: "Git & CI/CD",
      template:
        "Hello Kirill, {me}I want our reports and data code in Git, with every change reviewed and deployed through a pipeline instead of edited by hand in production. How would you set that up for us?",
      me: "{name} here. ",
    },
    {
      value: "automation",
      label: "n8n automation",
      template:
        "Hey Kirill, {me}I'd like n8n to take a routine manual task off my team, the kind of thing someone does by hand over and over. Can we have a quick chat so I can show you how it works today?",
      me: "{name} here. ",
    },
    {
      value: "ai-agent",
      label: "AI agent & chat with data",
      template:
        "Hi Kirill, {me}I want my team to ask questions of our data in plain language and get answers from our own numbers, not guesses. Could you walk me through how that would work for us?",
      me: "I'm {name}. ",
    },
    {
      value: "not-sure",
      label: "Not sure yet",
      template:
        "Hello Kirill, {me}I'm not sure yet what we need: maybe a new report, maybe some automation, maybe just a second look at what we already have. Could you hear me out and suggest where to start?",
      me: "my name is {name}. ",
    },
    {
      value: "other",
      label: "Other",
      // Trailing space: the caret lands after the colon and the visitor types right away.
      template: "Hey, {me}I'd like to ask about: ",
      me: "{name} here. ",
      needsText: true,
    },
  ],
  budgets: BUDGET_BANDS,
  labels: {
    topic: "What do you need?",
    name: "Name",
    email: "Email",
    message: "Message",
    budget: "Budget",
    optional: "(optional)",
    // Owner, 12-02, round 5: "Message", orange.
    submit: "Message",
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
  // Facts: delivery times from `lib/pricing.ts` (the owner's, 12-02), the pipeline from the /about "Git & CI/CD" point.
  promise: {
    lead: "Super speedy shipping, high-quality results.",
    body: `Small jobs ${DELIVERY.small}, medium ${DELIVERY.medium}, complex ${DELIVERY.large}, all versioned and deployed through a pipeline.`,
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
    messageOther: "Tell me what it's about.",
    name: "Keep the name on one line, under 100 characters.",
    server:
      "Something went wrong, and your message wasn't sent. Try again, or email me at {email}.",
    rateLimited:
      "You've sent a few messages already. Please email me directly at {email}.",
  },
  prefill: {
    chip: "About: {title}",
    message:
      "Hi Kirill, {me}I saw the {title} demo and I'd like something like it for our own data. What would it take to build one for us?",
    me: "this is {name}. ",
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

/** The longest name an auto text carries (the Name field takes 100). */
export const NAME_IN_MESSAGE_MAX = 60;

/** The Name field as an auto text says it: one line, no controls or angle brackets, trimmed, at most 60 characters. */
export function cleanName(raw: string | null | undefined): string {
  const s = (raw ?? "")
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(s).slice(0, NAME_IN_MESSAGE_MAX).join("").trim();
}

function render(
  template: string,
  me: string,
  name: string | undefined,
  vars: Record<string, string> = {},
): string {
  const n = cleanName(name);
  return fill(template, { ...vars, me: n ? fill(me, { name: n }) : "" });
}

/** A pill's auto text, introducing the visitor when `name` is not blank ("Hi Kirill, Josh here. I'd like …"). */
export function topicMessage(topic: Topic, name = ""): string {
  const t = contact.topics.find((x) => x.value === topic);
  return t ? render(t.template, t.me, name) : "";
}

/** The `?from=` case study's auto text, with the visitor's name as the pills have it. */
export function prefillMessage(title: string, name = ""): string {
  return render(contact.prefill.message, contact.prefill.me, name, { title });
}

/** Every auto text for this name: the pills', then the case study's when `title` is given. */
function autoTexts(name: string, title?: string): string[] {
  const texts = TOPICS.map((t) => topicMessage(t, name));
  return title === undefined ? texts : [...texts, prefillMessage(title, name)];
}

/**
 * The message body after a topic pill is pressed: the topic's auto text (with `name`) when the body is empty or still
 * exactly a pill's auto text for that name (one this form put there), else `null`, keep it: the visitor's own words
 * and the case-study prefill are never replaced.
 */
export function messageForTopic(
  current: string,
  topic: Topic,
  name = "",
): string | null {
  const next = topicMessage(topic, name);
  if (next === "") return null;
  const untouched =
    current.trim() === "" ||
    autoTexts(name).some((t) => t.trim() === current.trim());
  return untouched && current !== next ? next : null;
}

/**
 * The message body after the Name field changes from `prevName` to `nextName`: an auto text nobody touched (a pill's,
 * or the case study's when `title` is given) re-rendered for the new name, or without one when it is cleared; else
 * `null`, keep it. Once the visitor edits the body, the name never touches it.
 */
export function messageForName(
  current: string,
  prevName: string,
  nextName: string,
  title?: string,
): string | null {
  if (current.trim() === "") return null;
  const i = autoTexts(prevName, title).findIndex(
    (t) => t.trim() === current.trim(),
  );
  if (i < 0) return null;
  const next = autoTexts(nextName, title)[i];
  return next !== undefined && next !== current ? next : null;
}

/** True for a topic whose template only opens a sentence ("Other"): picking it puts the caret in the message. */
export function topicNeedsText(topic: Topic): boolean {
  return contact.topics.some((t) => t.value === topic && t.needsText);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Each opening template, with any name (or none) in its `{me}` slot, as a whole-string pattern. */
const BARE = contact.topics
  .filter((t) => t.needsText)
  .map((t) => {
    const [before = "", after = ""] = t.template.trim().split("{me}");
    const me = t.me
      .split("{name}")
      .map(escapeRe)
      .join(`[^\\n]{1,${NAME_IN_MESSAGE_MAX}}`);
    return new RegExp(`^${escapeRe(before)}(?:${me})?${escapeRe(after)}$`);
  });

/**
 * True when the message is only an opening template with nothing after it ("Hey, I'd like to ask about:", also with
 * the visitor's name in it): the schema refuses it as empty. Compared trimmed, since the schema trims the message.
 */
export function isBareTemplate(message: string): boolean {
  const m = message.trim();
  return BARE.some((re) => re.test(m));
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
