import { z } from "zod";

/**
 * The Supplier Inbox Copilot replay, as the site reads it (foundry/supplier-inbox/docs/SPEC.md § Data contracts,
 * adapted to a replay-only page: owner, 2026-12-01). One shape for every source, so the UI never knows where it came
 * from:
 *  - "golden"   → the dataset's answer key (foundry/supplier-inbox/data/), turned into this fixture by
 *                 scripts/supplier-inbox-fixture.ts. Expected outputs, not a model run: the UI says so.
 *  - "recorded" → a recorded Foundry run (later: the cache export, then the `supplier_inbox_demo` reader route).
 * Every object is `.strict()`: a field the UI does not know about fails the build, as with MDX frontmatter.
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

/** A document, or an email, that a flag or an answer rests on. `href` only for a PDF the site serves. */
const sourceRef = z
  .object({
    id: z.string().min(1), // "D05" or "em-016"
    kind: z.enum(["document", "email"]),
    label: z.string().min(1),
    href: z.string().startsWith("/").nullable(),
  })
  .strict();

const triage = z
  .object({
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

/** One extracted field. Confidence and page come with a recorded run; the answer key has neither. */
const field = z
  .object({
    key: z.string().min(1),
    value: z.union([z.string(), z.number(), z.boolean()]).nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    page: z.number().int().positive().nullable(),
  })
  .strict();

const lineItem = z
  .object({
    sku: z.string(),
    description: z.string(),
    qty: z.number(),
    unitPrice: z.number(),
    amount: z.number(),
  })
  .strict();

const priceRow = z
  .object({
    sku: z.string(),
    description: z.string(),
    price2026: z.number(),
    price2027: z.number(),
  })
  .strict();

const document = z
  .object({
    id: z.string().regex(/^D\d{2}$/),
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
    href: z.string().startsWith("/"),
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
    created: z.boolean(), // false for noise: no case, nothing stored
    summary: z.string().min(1),
    needsReview: z.boolean(),
    flags: z.array(flag),
  })
  .strict();

const sample = z
  .object({
    emailId: z.string().regex(/^em-\d{3}$/),
    title: z.string().min(1),
    shows: z.string().min(1),
    email: z
      .object({
        fromName: z.string(),
        fromAddress: z.string(),
        subject: z.string(),
        date: z.iso.datetime({ offset: true }),
        body: z.string(),
      })
      .strict(),
    triage,
    documents: z.array(document),
    case: caseRecord,
  })
  .strict();

const question = z
  .object({
    id: z.string().min(1),
    question: z.string().min(1).max(300),
    answer: z.string().min(1),
    citations: z.array(sourceRef),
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
    version: z.literal(1),
    source: z.enum(["golden", "recorded"]),
    company: z
      .object({
        name: z.string(),
        mailbox: z.string(),
        from: z.iso.date(),
        to: z.iso.date(),
      })
      .strict(),
    samples: z.array(sample).length(8),
    questions: z.array(question).min(1),
    scoreboard: scoreboard.nullable(),
  })
  .strict();

export type Replay = z.infer<typeof replaySchema>;
export type ReplaySample = Replay["samples"][number];
export type ReplayDocument = ReplaySample["documents"][number];
export type ReplayFlag = ReplaySample["case"]["flags"][number];
export type ReplayQuestion = Replay["questions"][number];
export type SourceRef = z.infer<typeof sourceRef>;
