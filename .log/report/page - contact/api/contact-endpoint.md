# POST /api/contact — server contract

If the current site already sends the contact form somewhere (SMTP, Resend, Postmark, an n8n webhook, …), **keep that transport** and wrap it in this contract.

## Request

Accepts `application/json` (fetch) **and** `application/x-www-form-urlencoded` (no-JS form POST).

```jsonc
{
  "topic": "powerbi",                 // optional, enum (see schema)
  "name": "Anna",                     // optional, ≤ 100
  "email": "anna@company.com",        // required, valid email, ≤ 254
  "message": "I saw the … demo. …",   // required, 10–5000 chars
  "budget": "2k-5k",                  // optional, enum
  "from": "pnl-suite",                // optional, must match a known showcase slug, else dropped
  "website": "",                      // honeypot, must be empty
  "startedAt": 1764671000000          // ms timestamp of form render
}
```

Validate against `content/contact-form.schema.json`. Trim strings; collapse more than 3 consecutive newlines; strip control characters.

## Anti-spam (no captcha)

1. **Honeypot:** `website` not empty → respond `200 {"ok":true}` (pretend success) and **drop** the message.
2. **Minimum fill time:** `now - startedAt < 3000ms` → the same silent drop.
3. **Rate limit:** max **3 messages per IP per hour** and **5 per email per day** → `429 {"ok":false,"error":"rate_limited"}`.
4. **Link flood:** more than 5 URLs in `message` → silent drop.
5. Log dropped submissions (without message bodies) to count spam.

## Responses (JSON mode)

| Status | Body | When |
|---|---|---|
| 200 | `{"ok":true}` | Sent (or silently dropped as spam) |
| 400 | `{"ok":false,"error":"validation","fields":{"email":"invalid","message":"too_short"}}` | Schema errors; field keys match input names |
| 429 | `{"ok":false,"error":"rate_limited"}` | Limits hit |
| 500 | `{"ok":false,"error":"server"}` | Transport failure (log it; alert the owner if possible) |

## Responses (form-POST mode)

- Success → `303 See Other` to `/contact?sent=1` (store the email in a short-lived signed cookie so the sent state can show it).
- Errors → `303` to `/contact?error={validation|rate_limited|server}`, with the submitted values kept in a short-lived signed cookie/session so the form re-renders filled in.

## Emails

**To owner** (`vosk.dev@gmail.com`), `Reply-To: {email}`:

```
Subject: [vosk.dev] {topicLabel or "New enquiry"} — {name or email}{ from ? " · re: " + itemTitle : "" }

Topic:   {topicLabel | —}
Budget:  {budgetLabel | —}
From:    {itemTitle} (https://vosk.dev/work/{from}) | —
Name:    {name | —}
Email:   {email}

{message}

—
Sent {ISO time} · {country from IP if available} · {user agent}
```

**Copy to sender** (from a no-reply address, `Reply-To: vosk.dev@gmail.com`):

```
Subject: Got your message — Kirill Vosk

Hi {name or "there"},

Thanks for writing. I'll reply within {replyTime}.

Your message:
> {message, quoted}

Kirill Vosk
Power BI & Microsoft Fabric consultant · https://vosk.dev
```

Plain text is fine; if HTML is used, match the site tokens and keep a text part. Send the copy only after the owner email succeeds. Never include the sender's message in a URL.

## Security

- Escape all user values in emails (HTML part) and logs.
- Header injection: reject CR/LF in `name` and `email`.
- CSRF: same-origin check on `Origin`/`Referer` for form POSTs (or the framework's CSRF token).
- Don't store messages beyond the mail transport's logs unless the privacy page says so.
