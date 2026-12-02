import type { LeadSource } from "./lead-source";
import { siteConfig } from "./site";

/**
 * The two transactional emails the contact form sends:
 *  - `renderContactEmail`   → notification that lands in the owner's inbox.
 *  - `renderAutoReplyEmail` → confirmation sent back to the visitor.
 * Both return `{ html, text }`: a styled site-palette HTML body (table-based +
 * inline styles for email-client compat) and a plaintext fallback. They share one
 * `shell()` so the two stay visually identical.
 *
 * Name/message/email are visitor-supplied, so every interpolated value is
 * HTML-escaped before it touches the markup — no injection into either email.
 */

/** Escape user input for safe inclusion in HTML (body + attributes). */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Site palette (mirrors globals.css) + the brand orange from the favicon.
const C = {
  bg: "#fff8e7",
  card: "#ffffff",
  footer: "#fffdf7",
  panel: "#f4ead0",
  border: "#e7dbbe",
  fg: "#1f1b16",
  muted: "#6f6a5f",
  primary: "#4f46e5",
  accent: "#ff991c",
} as const;

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const host = siteConfig.url.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** Wraps a body fragment in the branded card (VOSK header + shared footer). */
function shell(opts: {
  preheader: string;
  body: string;
  footer: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
</head>
<body style="margin:0;padding:0;background:${C.bg};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.card};border:1px solid ${C.border};border-radius:12px;overflow:hidden;font-family:${FONT};">

<tr><td style="padding:20px 28px;border-bottom:1px solid ${C.border};">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="30" height="30" align="center" valign="middle" style="width:30px;height:30px;background:${C.accent};border-radius:7px;color:${C.primary};font-family:${FONT};font-weight:700;font-size:16px;line-height:30px;">V</td>
<td style="padding-left:10px;font-family:${FONT};font-weight:600;font-size:15px;letter-spacing:.02em;color:${C.fg};">VOSK<span style="color:${C.muted};">.DEV</span></td>
</tr></table>
</td></tr>

<tr><td style="padding:28px;">${opts.body}</td></tr>

<tr><td style="padding:18px 28px;border-top:1px solid ${C.border};background:${C.footer};">
<p style="margin:0;font-size:12px;line-height:1.6;color:${C.muted};">${opts.footer}</p>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

// ── Reusable body pieces ─────────────────────────────────────────────────────

function eyebrow(label: string): string {
  return `<p style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:${C.accent};">${label}</p>`;
}
function heading(text: string): string {
  return `<h1 style="margin:0 0 22px;font-size:20px;font-weight:600;color:${C.fg};">${text}</h1>`;
}
function messagePanel(safeMessage: string): string {
  return `<div style="margin-top:16px;background:${C.panel};border:1px solid ${C.border};border-radius:10px;padding:18px 20px;font-size:15px;line-height:1.65;color:${C.fg};">${safeMessage}</div>`;
}
function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr>
<td style="border-radius:8px;background:${C.primary};">
<a href="${href}" style="display:inline-block;padding:11px 22px;font-family:${FONT};font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${label}</a>
</td></tr></table>`;
}

// ── 1. Notification → owner's inbox ──────────────────────────────────────────

/** The case study (or page) a "Contact now" came from: a showcase has its title and page; another page just its slug. */
export type CameFrom = { title: string; url?: string };

export type ContactEmailInput = {
  email: string;
  message: string;
  name?: string;
  topic?: string; // the topic's label
  budget?: string; // the budget's label
  cameFrom?: CameFrom;
  source?: LeadSource;
  sentAt?: Date;
};

/**
 * The Source block's rows (R-07): landing page, campaign tags, and whether a Google click id came with the visit.
 * The id itself is never printed. The page a "Contact now" came from is the `From` row above it, not here.
 */
export function sourceRows(source: LeadSource = {}): [string, string][] {
  const rest: LeadSource = { ...source, from: undefined };
  if (!Object.values(rest).some(Boolean)) return [["Source", "not recorded"]];
  const tags: [string, string | undefined][] = [
    [
      "Source / medium",
      [rest.utm_source, rest.utm_medium].filter(Boolean).join(" / "),
    ],
    ["Campaign", rest.utm_campaign],
    ["Keyword", rest.utm_term],
    ["Ad", rest.utm_content],
  ];
  const present = tags.filter((r): r is [string, string] => Boolean(r[1]));
  return [
    ["Landing page", rest.landing_path ?? "not recorded"],
    ...(present.length
      ? present
      : [["Campaign tags", "none"] as [string, string]]),
    ["Google Ads click", rest.gclid ? "yes" : "no"],
  ];
}

/**
 * The owner's subject line (handoff `api/contact-endpoint.md`): `[host] {topic or "New enquiry"} — {name or email}`,
 * plus ` · re: {case study}`. Name and email never hold a line break (the schema refuses one).
 */
export function contactSubject(input: ContactEmailInput): string {
  const who = input.name || input.email;
  const re = input.cameFrom ? ` · re: ${input.cameFrom.title}` : "";
  return `[${host}] ${input.topic ?? "New enquiry"} — ${who}${re}`;
}

/** The labelled rows at the top of the owner's email, in the contract's order. */
function detailRows(input: ContactEmailInput): [string, string][] {
  const from = input.cameFrom
    ? input.cameFrom.url
      ? `${input.cameFrom.title} (${input.cameFrom.url})`
      : input.cameFrom.title
    : "—";
  return [
    ["Topic", input.topic ?? "—"],
    ["Budget", input.budget ?? "—"],
    ["From", from],
    ["Name", input.name || "—"],
    ["Email", input.email],
  ];
}

export function renderContactEmail(input: ContactEmailInput): {
  html: string;
  text: string;
} {
  const { email, message } = input;
  const details = detailRows(input);
  const source = sourceRows(input.source);
  const sentAt = (input.sentAt ?? new Date()).toISOString();

  const text = [
    ...details.map(([label, value]) => `${`${label}:`.padEnd(8)} ${value}`),
    "",
    message,
    "",
    "Source",
    ...source.map(([label, value]) => `${label}: ${value}`),
    "",
    "—",
    `Sent ${sentAt}. Reply to this email to answer ${email}.`,
  ].join("\n");

  const safeEmail = escapeHtml(email);
  const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");
  const replyHref = escapeHtml(
    `mailto:${email}?subject=${encodeURIComponent("Re: your message")}`,
  );

  const row = (label: string, value: string, width: number) => `<tr>
<td style="padding:4px 0;font-size:13px;color:${C.muted};width:${width}px;vertical-align:top;">${label}</td>
<td style="padding:4px 0;font-size:14px;color:${C.fg};word-break:break-word;">${value}</td>
</tr>`;

  const body = `${eyebrow("New enquiry")}${heading("You've got a new message")}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${details
  .map(([label, value]) =>
    label === "Email"
      ? row(
          label,
          `<a href="mailto:${safeEmail}" style="color:${C.primary};text-decoration:none;font-weight:500;">${safeEmail}</a>`,
          72,
        )
      : row(label, escapeHtml(value), 72),
  )
  .join("\n")}
</table>
${messagePanel(safeMessage)}
${button(replyHref, `Reply to ${safeEmail}`)}
<p style="margin:28px 0 6px;font-size:12px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:${C.muted};">Source</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${source.map(([label, value]) => row(label, escapeHtml(value), 132)).join("\n")}
</table>`;

  const html = shell({
    preheader: escapeHtml(contactSubject(input)),
    body,
    footer: `Sent ${escapeHtml(sentAt)} from the contact form at <a href="${escapeHtml(siteConfig.url)}" style="color:${C.muted};">${escapeHtml(host)}</a>. Just hit reply — it goes straight to the sender.`,
  });

  return { html, text };
}

// ── 2. Copy → visitor ────────────────────────────────────────────────────────

/** The visitor's subject line (handoff contract): "Got your message — {author}". */
export const autoReplySubject = `Got your message — ${siteConfig.author.name}`;

/**
 * The confirmation to the visitor. It never repeats anything the visitor typed, the message or the name (11-25 audit):
 * the form takes any address, so an echo would let a stranger mail their own text to someone else from this domain.
 * The handoff's "Hi {name}" and quoted message are left out for that reason. The reply time is said only when the owner
 * has set one (`siteConfig.replyTime`).
 */
export function renderAutoReplyEmail(): { html: string; text: string } {
  const { author, replyTime } = siteConfig;
  const site = siteConfig.url.replace(/\/$/, "");
  const workUrl = `${site}/work`;
  const promise = replyTime
    ? `Thanks for writing. I'll reply within ${replyTime}.`
    : "Thanks for writing. I'll get back to you personally.";

  const text = [
    "Hi there,",
    "",
    promise,
    "",
    `In the meantime, you can browse the showcase: ${workUrl}`,
    "",
    author.name,
    `${author.jobTitle} · ${site}`,
  ].join("\n");

  const body = `${eyebrow("Message received")}${heading("Got your message")}
<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${C.fg};">Hi there,</p>
<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${C.fg};">${escapeHtml(promise)}</p>
${button(escapeHtml(workUrl), "Browse the showcase")}
<p style="margin:24px 0 0;font-size:14px;color:${C.fg};">${escapeHtml(author.name)}<br><span style="color:${C.muted};">${escapeHtml(author.jobTitle)} · ${escapeHtml(host)}</span></p>`;

  const html = shell({
    preheader: escapeHtml(promise),
    body,
    footer: `You're receiving this because you contacted ${siteConfig.name} through <a href="${escapeHtml(siteConfig.url)}" style="color:${C.muted};">${escapeHtml(host)}</a>. This inbox is monitored — just reply if you'd like to add anything.`,
  });

  return { html, text };
}
