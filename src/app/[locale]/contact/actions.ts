"use server";

import { headers } from "next/headers";
import { Resend } from "resend";
import {
  contactFieldErrors,
  contactSchema,
  leadSourceSchema,
  payloadFromFormData,
  type ContactState,
  type ContactValues,
} from "@/lib/schema";
import { SOURCE_FIELDS } from "@/lib/lead-source";
import { getContactConfig } from "@/lib/contact-config";
import { budgetLabel, contact, fill, topicLabel } from "@/lib/contact";
import {
  autoReplySubject,
  contactSubject,
  renderAutoReplyEmail,
  renderContactEmail,
  type CameFrom,
} from "@/lib/contact-email";
import { getShowcase } from "@/lib/work";
import { absoluteUrl, siteConfig } from "@/lib/site";

/**
 * The contact form's Server Action: the handoff's `POST /api/contact` contract (`.log/report/page - contact/api/
 * contact-endpoint.md`) on the existing transport (Resend). One action serves both modes: with JS the form calls it and
 * shows the result in place; without JS the browser POSTs the form to the page, Next runs this action and renders the
 * page with its result, filled in again on an error. Next checks the request's Origin against its host before an action
 * runs (its built-in CSRF guard), so no token is added here.
 *
 * Anti-spam, no captcha: a filled honeypot, a fill under 3 s and a message with more than 5 links are dropped silently
 * (the visitor sees "sent"); 3 messages per IP an hour and 5 per address a day, then a rate-limit error.
 */

// Best-effort in-memory limits. On serverless this is per instance and resets on a cold start: enough to blunt casual
// abuse on a low-traffic site. Upgrade path (if abuse appears): a shared store like Upstash Ratelimit.
const LIMITS = {
  ip: { max: 3, windowMs: 60 * 60 * 1000 },
  email: { max: 5, windowMs: 24 * 60 * 60 * 1000 },
} as const;
const hits = new Map<string, number[]>();

// A person needs more than this to type an address and a message; a script posts at once (11-25).
const MIN_FILL_MS = 3000;
const MAX_LINKS = 5;
const LINK = /\bhttps?:\/\/|\bwww\./gi;

function recent(key: string, windowMs: number, now: number): number[] {
  return (hits.get(key) ?? []).filter((t) => now - t < windowMs);
}

/** Whether either limit is reached; when not, the message is counted against both. */
function isRateLimited(ip: string, email: string, now: number): boolean {
  const ipKey = `ip:${ip}`;
  const emailKey = `email:${email.toLowerCase()}`;
  const byIp = recent(ipKey, LIMITS.ip.windowMs, now);
  const byEmail = recent(emailKey, LIMITS.email.windowMs, now);
  if (byIp.length >= LIMITS.ip.max || byEmail.length >= LIMITS.email.max)
    return true;
  hits.set(ipKey, [...byIp, now]);
  hits.set(emailKey, [...byEmail, now]);
  return false;
}

/**
 * How long the form was open. The page sends `elapsed`, measured in the browser (no clock skew); without JS there is
 * only `startedAt`, stamped when the page was rendered, compared with this server's clock.
 */
function fillTime(formData: FormData, now: number): number {
  const elapsed = formData.get("elapsed");
  if (typeof elapsed === "string" && elapsed !== "") return Number(elapsed);
  const startedAt = formData.get("startedAt");
  if (typeof startedAt === "string" && startedAt !== "")
    return now - Number(startedAt);
  return Number.NaN;
}

function sent(email: string): ContactState {
  return { status: "success", email, replyTime: siteConfig.replyTime };
}

/** Spam is answered like a sent message and dropped; the log names the reason, never the message. */
function drop(reason: string, email: string): ContactState {
  console.info(`contact: dropped (${reason})`);
  return sent(email);
}

/** A server or rate-limit error, its banner naming the owner's address; the values go back to the form. */
function failed(
  error: "rate_limited" | "server",
  values: ContactValues,
): ContactState {
  const template =
    error === "rate_limited"
      ? contact.errors.rateLimited
      : contact.errors.server;
  return {
    status: "error",
    error,
    message: fill(template, { email: siteConfig.contactEmail }),
    values,
  };
}

const str = (formData: FormData, key: string, max: number): string =>
  String(formData.get(key) ?? "").slice(0, max);

/** What the visitor typed, capped, for the form to show again after an error. */
function valuesOf(formData: FormData): ContactValues {
  return {
    topic: str(formData, "topic", 40),
    name: str(formData, "name", 200),
    email: str(formData, "email", 300),
    message: str(formData, "message", 6000),
    budget: str(formData, "budget", 40),
  };
}

/** The showcase's title and page for a known slug; any other slug ("about") as itself. */
function cameFrom(slug: string | undefined): CameFrom | undefined {
  if (!slug) return undefined;
  const s = getShowcase(slug);
  return s
    ? { title: s.title.en, url: absoluteUrl("en", `/work/${slug}`) }
    : { title: slug };
}

export async function submitContactForm(
  _prev: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const now = Date.now();
  const values = valuesOf(formData);
  const typedEmail = values.email?.trim() ?? "";

  // Honeypot first, before any validation: bots fill hidden fields.
  if (str(formData, "website", 200).trim() !== "")
    return drop("honeypot", typedEmail);
  const filled = fillTime(formData, now);
  if (!Number.isFinite(filled) || filled < MIN_FILL_MS)
    return drop("too fast", typedEmail);

  const parsed = contactSchema.safeParse(payloadFromFormData(formData));
  if (!parsed.success)
    return {
      status: "error",
      error: "validation",
      fields: contactFieldErrors(parsed.error),
      values,
    };
  const input = parsed.data;

  if ((input.message.match(LINK)?.length ?? 0) > MAX_LINKS)
    return drop("links", input.email);

  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  if (isRateLimited(ip, input.email, now))
    return failed("rate_limited", values);

  const { apiKey, to, from } = getContactConfig();
  if (!apiKey) {
    console.error("contact: RESEND_API_KEY is not set");
    return failed("server", values);
  }

  // R-07: where the visitor came from; any bad value is dropped, never an error.
  const source = leadSourceSchema.parse(
    Object.fromEntries(
      SOURCE_FIELDS.map((f) => [f, formData.get(f) ?? undefined]),
    ),
  );
  const emailInput = {
    email: input.email,
    message: input.message,
    name: input.name || undefined,
    topic: topicLabel(input.topic),
    budget: budgetLabel(input.budget),
    cameFrom: cameFrom(input.from),
    source,
    sentAt: new Date(now),
  };

  try {
    const resend = new Resend(apiKey);
    const { html, text } = renderContactEmail(emailInput);
    const { error } = await resend.emails.send({
      from,
      to,
      replyTo: input.email,
      subject: contactSubject(emailInput),
      html,
      text,
    });
    if (error) {
      console.error(`contact: owner email failed (${error.name})`);
      return failed("server", values);
    }

    // The copy to the visitor, only after the owner's email went: best-effort. The lead already reached the inbox, so
    // a failure here must not fail the submission; `replyTo` points at the owner so the visitor's reply lands there.
    try {
      const reply = renderAutoReplyEmail();
      await resend.emails.send({
        from,
        to: input.email,
        replyTo: to,
        subject: autoReplySubject,
        html: reply.html,
        text: reply.text,
      });
    } catch {
      // Swallow: the notification succeeded; the confirmation is non-critical.
    }
  } catch {
    console.error("contact: owner email failed (transport)");
    return failed("server", values);
  }

  return sent(input.email);
}
