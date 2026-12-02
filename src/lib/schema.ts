import { z } from "zod";
import { BUDGETS, TOPICS, contact, isBareTemplate } from "./contact";
import { FROM_PATTERN, SOURCE_MAX } from "./lead-source";

/**
 * The contact form's payload (owner's handoff 12-02, `content/contact-form.schema.json`), one Zod schema for both
 * sides: the form checks it before sending (on blur and on submit) and the Server Action checks it again before any
 * email goes out. `.strict()`: a key outside the JSON Schema is refused. Strings are trimmed; the message also loses
 * control characters and keeps at most three line breaks in a row; a line break in the name or the email (header
 * injection) is refused, not cleaned.
 */

const NO_LINE_BREAK = /^[^\r\n]*$/;
// C0 controls and DEL, except tab and line feed (the message keeps its lines).
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F]/g;

function cleanMessage(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

const e = contact.errors;

export const contactSchema = z
  .object({
    topic: z.enum(TOPICS).optional(),
    name: z
      .string()
      .trim()
      .max(100, e.name)
      .regex(NO_LINE_BREAK, e.name)
      .transform((s) => s.replace(CONTROL, ""))
      .optional(),
    email: z
      .string(e.email)
      .trim()
      .regex(NO_LINE_BREAK, e.email)
      .pipe(z.email(e.email).max(254, e.email)),
    message: z
      .string(e.message)
      .transform(cleanMessage)
      .pipe(
        z
          .string()
          .min(10, e.message)
          .max(5000, e.messageTooLong)
          // The "Other" pill's opening with nothing after it is an empty message (owner, 12-02, round 5).
          .refine((m) => !isBareTemplate(m), e.messageOther),
      ),
    budget: z.enum(BUDGETS).optional(),
    // The page a "Contact now" came from: a slug or nothing, never an error (an unknown value is dropped).
    from: z.string().regex(FROM_PATTERN).optional().catch(undefined),
    // The honeypot. The action drops a filled one before this schema runs; it is here so the shape matches the JSON
    // Schema.
    website: z.string().trim().max(0).optional(),
    // When the form was rendered (ms): the no-JS fill-time check.
    startedAt: z.number().int().min(0).optional(),
  })
  .strict();

export type ContactInput = z.infer<typeof contactSchema>;

/** The payload's keys, in the form's order: the first invalid one gets focus. */
export const CONTACT_FIELDS = [
  "topic",
  "name",
  "email",
  "message",
  "budget",
  "from",
  "website",
  "startedAt",
] as const;
type ContactField = (typeof CONTACT_FIELDS)[number];

/**
 * The payload from a submitted form, the same on both sides: only the schema's keys, an empty value read as absent,
 * `startedAt` as a number. A missing `email` or `message` stays absent, so the schema reports it.
 */
export function payloadFromFormData(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of CONTACT_FIELDS) {
    const v = fd.get(key);
    if (typeof v !== "string" || v === "") continue;
    out[key] = key === "startedAt" ? Number(v) : v;
  }
  return out;
}

/** The fields a visitor sees an error on. */
export type ContactErrorField = "name" | "email" | "message";
export type ContactFieldErrors = Partial<Record<ContactErrorField, string>>;

/** The first message per field of a failed parse, for the fields that show one. */
export function contactFieldErrors(error: z.ZodError): ContactFieldErrors {
  const out: ContactFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as ContactField | undefined;
    if (key === "name" || key === "email" || key === "message")
      out[key] ??= issue.message;
  }
  // A shape problem nobody can fix in the form (a tampered topic or budget) still needs a visible error.
  if (Object.keys(out).length === 0 && error.issues.length > 0)
    out.message = e.message;
  return out;
}

/** What the visitor typed, sent back with an error so the form re-renders filled in (with or without JS). */
export type ContactValues = Partial<
  Record<"topic" | "name" | "email" | "message" | "budget", string>
>;

/**
 * State shared by the Server Action and the form. `success` carries the address the sent view names; an error carries
 * the values back, and a server or rate-limit error its banner text, which names the owner's address.
 */
export type ContactState =
  | { status: "idle" }
  | { status: "success"; email: string }
  | {
      status: "error";
      error: "validation" | "rate_limited" | "server";
      fields?: ContactFieldErrors;
      message?: string;
      values: ContactValues;
    };

/** One source value: trimmed and capped, empty or not a string → absent. Never fails, so it never blocks a send. */
const sourceValue = z
  .string()
  .trim()
  .transform((s) => s.slice(0, SOURCE_MAX) || undefined)
  .optional()
  .catch(undefined);

/**
 * Where the visitor came from (R-07, `lead-source.ts`): the landing path and its campaign tags, sent by the form.
 * Unknown keys are stripped, not rejected: the source is optional context, not input to check.
 */
export const leadSourceSchema = z.object({
  landing_path: sourceValue,
  utm_source: sourceValue,
  utm_medium: sourceValue,
  utm_campaign: sourceValue,
  utm_term: sourceValue,
  utm_content: sourceValue,
  gclid: sourceValue,
  // The page a "Contact now" came from (owner, 12-02): a slug or nothing, never an error.
  from: z.string().trim().regex(FROM_PATTERN).optional().catch(undefined),
});
