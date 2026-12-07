import { z } from "zod";

/**
 * The Supplier Inbox Copilot replay, version 2: the whole 30-email mailbox as the Foundry runs recorded it
 * (owner, 2026-12-03, `.log/report/2026-12-03-supplier-inbox-finalize-plan.md` § 1a). Written by
 * `foundry/supplier-inbox/tools/export_replay.py` from the run cache; the site holds no Azure credential.
 *
 * Every stage says where it comes from, because the stages land one after another:
 *  - "recorded" → a real model or service call, replayed with its timing, tokens and cost.
 *  - "golden"   → the dataset's answer key (expected outputs, not a run). The UI says so wherever it shows one.
 * Today triage and the document reads are recorded; the case flags and the answers are the answer key; drafted replies
 * are absent (`draft: null`) until that stage exists.
 *
 * Every object is `.strict()`: a field the UI does not know fails the build, as with MDX frontmatter.
 * Client-safe: no server module here; client components import the types only.
 */

export const TRIAGE_TYPES = [
  "invoice",
  "quote",
  "order_confirmation",
  "delivery_notice",
  "price_list",
  "contract",
  "credit_note",
  "bank_detail_change",
  "follow_up",
  "noise",
] as const;

export const INTENTS = [
  "request_payment",
  "provide_quote",
  "confirm_order",
  "notify_delivery",
  "notify_delay",
  "announce_price_change",
  "propose_renewal",
  "issue_credit",
  "change_bank_details",
  "ask_question",
  "none",
] as const;

export const RISK_FLAGS = [
  "bank_detail_change",
  "lookalike_domain",
  "embedded_instruction",
  "unknown_sender",
] as const;

export const CASE_FLAGS = [
  "price_mismatch",
  "duplicate_invoice",
  "delivery_delay",
  "bank_detail_change",
  "price_increase",
  "renewal_deadline",
] as const;

const origin = z.enum(["recorded", "golden"]);
const emailId = z.string().regex(/^em-\d{3}$/);
const documentId = z.string().regex(/^D\d{2}$/);
/** A site path under the showcase's own public folder: never an absolute URL. */
const sitePath = z.string().regex(/^\/samples\/supplier-inbox\/[\w./-]+$/);
const unit = z.number().min(0).max(1);

/** A document, or an email, that a flag, a draft or an answer rests on. `href` only for a PDF the site serves. */
const sourceRef = z
  .object({
    id: z.string().min(1), // "D05" or "em-016"
    kind: z.enum(["document", "email"]),
    label: z.string().min(1),
    href: sitePath.nullable(),
    page: z.number().int().positive().nullable(),
  })
  .strict();

/**
 * Where a value sits on its page: the box around Content Understanding's polygon, as fractions of the page's width
 * and height (0–1, origin top left), so the overlay scales with the image.
 */
const region = z
  .object({
    page: z.number().int().positive(),
    x: unit,
    y: unit,
    w: unit,
    h: unit,
  })
  .strict();

/**
 * One call to a model or a service, as the run ledger has it. `target` is the model or the analyzer; the cost is
 * repriced from the recorded usage with the exporter's price table (list prices, an estimate, never an invoice).
 */
const call = z
  .object({
    stage: z.enum(["triage", "read-docs", "reconcile", "draft", "answer"]),
    item: z.string().min(1), // "em-014" or "D05"
    service: z.enum(["model", "content-understanding"]),
    target: z.string().min(1),
    models: z.array(z.string().min(1)), // the models behind the call (an analyzer names its completion model)
    at: z.iso.datetime({ offset: true }),
    ms: z.number().int().nonnegative(),
    tokensIn: z.number().int().nonnegative(),
    tokensCached: z.number().int().nonnegative(),
    tokensOut: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
    costUsd: z.number().nonnegative().nullable(),
  })
  .strict();

const triage = z
  .object({
    source: origin,
    promptVersion: z.string().min(1),
    type: z.enum(TRIAGE_TYPES),
    intent: z.enum(INTENTS),
    supplier: z.string().nullable(),
    language: z.string().min(2),
    urgency: z.enum(["low", "normal", "high"]),
    references: z.record(z.string(), z.string()),
    riskFlags: z.array(z.enum(RISK_FLAGS)),
    senderVerified: z.boolean(),
  })
  .strict();

/** One field read from a document. Confidence is a hint, not a rule (the prebuilt invoice reader scores low on right values). */
const field = z
  .object({
    key: z.string().min(1),
    value: z.union([z.string(), z.number(), z.boolean()]).nullable(),
    confidence: unit.nullable(),
    region: region.nullable(),
  })
  .strict();

const lineItem = z
  .object({
    sku: z.string().nullable(),
    description: z.string().nullable(),
    qty: z.number().nullable(),
    unitPrice: z.number().nullable(),
    amount: z.number().nullable(),
    confidence: unit.nullable(),
    region: region.nullable(),
  })
  .strict();

const priceRow = z
  .object({
    sku: z.string(),
    description: z.string(),
    price2026: z.number(),
    price2027: z.number(),
    region: region.nullable(),
  })
  .strict();

const page = z
  .object({
    number: z.number().int().positive(),
    image: sitePath,
    width: z.number().int().positive(), // the image's pixels
    height: z.number().int().positive(),
  })
  .strict();

const document = z
  .object({
    id: documentId,
    source: origin,
    kind: z.enum([
      "invoice",
      "quote",
      "contract",
      "price_list",
      "credit_note",
      "letter",
    ]),
    analyzer: z.string().min(1),
    format: z.enum(["digital", "scan", "photo"]),
    fileName: z.string().min(1),
    href: sitePath,
    pages: z.array(page).min(1),
    fields: z.array(field),
    lineItems: z.array(lineItem),
    priceRows: z.array(priceRow),
  })
  .strict();

const flag = z
  .object({
    type: z.enum(CASE_FLAGS),
    message: z.string().min(1),
    amount: z.number().nullable(),
    currency: z.string().nullable(),
    date: z.iso.date().nullable(),
    evidence: z.array(sourceRef).min(1),
  })
  .strict();

const caseRecord = z
  .object({
    source: origin,
    created: z.boolean(), // false for noise: no case, nothing stored
    summary: z.string().min(1),
    needsReview: z.boolean(),
    flags: z.array(flag),
  })
  .strict();

/**
 * The reply the agent drafted, for a person to approve or reject. Never sent: `nextStep` says what a real build would
 * do on approval. Every figure in `body` equals the case record (checked in code by the pipeline, not here).
 */
const draft = z
  .object({
    source: origin,
    to: z.enum(["supplier", "accounts_payable"]),
    recipient: z.string().min(1),
    subject: z.string().min(1),
    body: z.string().min(1),
    citations: z.array(sourceRef),
    nextStep: z.string().min(1),
  })
  .strict();

const email = z
  .object({
    id: emailId,
    // one of the eight guided-tour samples: what it is and what it shows
    tour: z
      .object({ title: z.string().min(1), shows: z.string().min(1) })
      .strict()
      .nullable(),
    fromName: z.string(),
    fromAddress: z.string(),
    subject: z.string(),
    date: z.iso.datetime({ offset: true }),
    body: z.string(),
    triage,
    documents: z.array(document),
    case: caseRecord.nullable(),
    draft: draft.nullable(),
    calls: z.array(call),
  })
  .strict();

const question = z
  .object({
    id: z.string().min(1),
    source: origin,
    question: z.string().min(1).max(300),
    answer: z.string().min(1),
    citations: z.array(sourceRef),
  })
  .strict();

/** The recorded runs in one place: what was called, what it cost, and the pipeline's own gates. */
const run = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    calls: z.number().int().nonnegative(),
    ms: z.number().int().nonnegative(),
    tokensIn: z.number().int().nonnegative(),
    tokensOut: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
    costUsd: z.number().nonnegative(),
    models: z.array(z.string().min(1)),
    prices: z.string().min(1), // where the cost figures come from, in words
    // null = not judged yet (e.g. a gate that needs all 30 emails on one prompt version)
    gates: z.array(
      z
        .object({ name: z.string().min(1), passed: z.boolean().nullable() })
        .strict(),
    ),
  })
  .strict();

/** SPEC § Scoreboard file. Null until a real evaluation run exists: placeholder numbers are never published. */
const scoreboard = z
  .object({
    runAt: z.iso.datetime({ offset: true }),
    stages: z.array(
      z
        .object({
          stage: z.string(),
          metric: z.string(),
          value: z.number(),
          gate: z.number(),
          passed: z.boolean(),
        })
        .strict(),
    ),
    models: z.array(
      z
        .object({
          model: z.string(),
          groundedness: z.number(),
          citationAccuracy: z.number(),
          p50Ms: z.number(),
          tokensPerAnswer: z.number(),
        })
        .strict(),
    ),
  })
  .strict();

export const replaySchema = z
  .object({
    version: z.literal(2),
    exportedAt: z.iso.datetime({ offset: true }),
    company: z
      .object({
        name: z.string(),
        mailbox: z.string(),
        from: z.iso.date(),
        to: z.iso.date(),
      })
      .strict(),
    emails: z.array(email).length(30),
    questions: z.array(question).min(1),
    run,
    scoreboard: scoreboard.nullable(),
  })
  .strict()
  .superRefine((replay, ctx) => {
    const tour = replay.emails.filter((e) => e.tour).length;
    if (tour !== 8)
      ctx.addIssue({
        code: "custom",
        message: `the guided tour is 8 emails, got ${tour}`,
      });
    const ids = replay.emails.map((e) => e.id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", message: "duplicate email id" });
    // a region must point at a page the document has an image for
    for (const e of replay.emails)
      for (const d of e.documents) {
        const pages = new Set(d.pages.map((p) => p.number));
        const regions = [...d.fields, ...d.lineItems, ...d.priceRows].flatMap(
          (x) => (x.region ? [x.region] : []),
        );
        for (const r of regions)
          if (!pages.has(r.page))
            ctx.addIssue({
              code: "custom",
              message: `${d.id}: a region on page ${r.page}, which has no image`,
            });
      }
  });

export type Replay = z.infer<typeof replaySchema>;
export type ReplayEmail = Replay["emails"][number];
export type ReplayTriage = ReplayEmail["triage"];
export type ReplayDocument = ReplayEmail["documents"][number];
export type ReplayRegion = z.infer<typeof region>;
export type ReplayCase = NonNullable<ReplayEmail["case"]>;
export type ReplayFlag = ReplayCase["flags"][number];
export type ReplayDraft = NonNullable<ReplayEmail["draft"]>;
export type ReplayCall = ReplayEmail["calls"][number];
export type ReplayRun = Replay["run"];
export type ReplayQuestion = Replay["questions"][number];
export type SourceRef = z.infer<typeof sourceRef>;
