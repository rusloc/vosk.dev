# Contact page — build spec

Route: `/contact` · Language: English · Style: sparse, minimal (same system as `/about`)

## 1. Goal

One 16:9 screen (1440×810 reference, no vertical scroll) whose single job is a **sent message**.
The orange accent is used only on **Send message**. The header has **no** "Message" button on this page (it would point to itself).

## 2. Layout (desktop ≥ 1024px)

```
┌──────────────────────────────────────────────────────────────┐
│ VOSK          Home Showcase Blog Services About [Contact]    │  header, no border, no Message button
│                                                              │
│  CONTACT                                  OTHER WAYS         │
│  Let's talk about your data   (48px)      vosk.dev@gmail.com [Copy]
│  The first call is free. …   (18px)       ─────────────────  │
│                                           Book a free 30-min call ↗
│  [About: Management P&L report ×]  ← only when ?from=…       │
│  What do you need?                        LinkedIn  Message me ↗
│  (Power BI / Fabric report)(Data eng.)(n8n)(AI chat)(Not sure)│
│                                           WHAT HAPPENS NEXT  │
│  Name (optional)        Email             ① I reply within … │
│  [______________]       [______________]  ② Free 30-min call │
│  Message                                  ③ Fixed quote or   │
│  [__________________________________]       monthly plan     │
│  Budget (optional)          [Send message →]                 │
│  [Not sure yet        ▾]                  ● Available for    │
│  I only use your email to reply. Privacy     new projects    │
│                                                              │
│  © VOSK 2026                                       Privacy   │
└──────────────────────────────────────────────────────────────┘
```

- Container `max-width: 1200px`, padding 32px; `main` padding-top 40px.
- Two columns in a wrapping flex row, gap 96px: form column `flex: 999 1 560px; max-width: 640px`; aside `flex: 1 1 320px; max-width: 400px; padding-top: 32px`.
- No cards or boxes. Fields have a subtle fill (`--field-bg`). The aside uses 1px hairlines only.

## 3. Form

| # | Field | Control | Rules |
|---|---|---|---|
| 0 | Case-study chip | Pill with ✕ | Shown only when `?from={slug}` matches a known showcase item. Text: "About: {item title}". ✕ removes it (and the hidden `from` value). |
| 1 | What do you need? | Single-select pill group (5 options, see `contact.json`) | Optional. Semantics: `<fieldset>` + `<legend>`; implement as real `<input type="radio">` styled as pills (visually-hidden input, label = pill). Selected pill is dark filled; others outlined. Keyboard: arrow keys move within the group. |
| 2 | Name (optional) | `<input type=text autocomplete=name>` | Max 100 chars. |
| 3 | Email | `<input type=email autocomplete=email required>` | Required; validated on blur and on submit. |
| 4 | Message | `<textarea rows=4>` | Required, 10–5000 chars. `resize: vertical`, min-height 120px. |
| 5 | Budget (optional) | `<select>` | Options from `contact.json`; default "Not sure yet". |
| — | Honeypot | `<input name="website" tabindex="-1" autocomplete="off">` | Visually hidden (off-screen, not `display:none`), `aria-hidden="true"`. Must be empty. |
| — | `from` | `<input type=hidden>` | The case-study slug, if any. |
| — | `startedAt` | `<input type=hidden>` | Timestamp of form render (server rejects < 3s fills). |

- Name and Email sit side by side (each `flex: 1 1 220px`). Budget and the Send button share the last row; the button aligns to the bottom of the select.
- Labels sit above fields, 15px/600; "(optional)" in 400 muted. Placeholders are hints only, never the label.
- Field height 48px, radius 10px, 1px `--field-border`; focus: 3px `--c-link` ring, offset 2px.
- Under the button: "I only use your email to reply. Privacy" (13px muted, Privacy links to `/privacy`).

### Prefill from case studies

The Showcase pages link to `/contact?from={slug}`. When `from` matches an item:

- Show the chip "About: {title}".
- Preselect the topic that matches the item's kind (`powerbi`/`web-report` → "Power BI / Fabric report"; `automation` → "n8n automation"; AI-chat items → "AI chat on my data").
- Prefill the message with "I saw the {title} demo. " and put the caret at the end.
- Unknown or missing `from` → no chip, nothing preselected. Never echo raw query text into the page.

## 4. States

| State | Behaviour |
|---|---|
| Default | As drawn. |
| Field error | Red 1.5px border (`--c-error`), `aria-invalid="true"`, message below in 13px `--c-error`, linked with `aria-describedby`. Email: "Enter a full email address so I can reply." Message: "Add a few words about what you need." On submit with errors, focus moves to the first invalid field. |
| Sending | The button is disabled and reads "Sending…" with a small spinner; fields stay editable but submission is locked. |
| Sent | The form is replaced in place (same column, no page jump) by: a green check circle, the H2 "Thanks, your message is in my inbox", "I'll reply to **{email}** within {replyTime}. A copy of your message is on its way to you.", and the links "Browse the showcase while you wait →" and "Send another message" (resets the form). It is a `role="status"` region, and focus moves to its heading. |
| Server error | A banner above the button: "Something went wrong, and your message wasn't sent. Try again, or email me at vosk.dev@gmail.com." The field values are kept. |
| Rate limited | The same banner with "You've sent a few messages already. Please email me directly at vosk.dev@gmail.com." |

**No-JS:** the form `POST`s to `/api/contact`; the server answers `303` to `/contact?sent=1` (sent state) or back to `/contact?error=1` with values preserved via a short-lived cookie/session. With JS, submit via `fetch`, no reload.

## 5. Aside

- **Other ways** (13px uppercase label):
  - Email row: `mailto:` link + a "Copy" button (Clipboard API; the label changes to "Copied" for 2s; falls back to selecting the text).
  - "Book a free 30-min call" → calendar URL, new tab. **Render only if `calendarUrl` is set.**
  - LinkedIn → "Message me ↗", new tab.
  - Rows are separated by 1px hairlines.
- **What happens next**: 3 numbered steps (outlined 26px circles), copy from `contact.json`; the reply time comes from `replyTime`.
- **Availability**: green dot + "Available for new projects", from the same site-wide flag as About/Showcase; hidden when false.

## 6. Responsive

| Width | Behaviour |
|---|---|
| ≥ 1024px | As drawn; no scroll at ≥ 1280×720. |
| 640–1023px | The aside drops below the form (full width); "What happens next" stays. |
| < 640px | H1 36px. Name/Email and Budget/Send stack; Send is full width. The pills wrap. The aside sits below with "Other ways" first. |

Inputs use 16px text so iOS doesn't zoom on focus.

## 7. Accessibility

- One H1 ("Let's talk about your data"); the "CONTACT" eyebrow is a plain `<span>`.
- Every control has a visible `<label>`; the topic group is a `<fieldset>`/`<legend>` radio group.
- Errors are announced (`aria-live="polite"` on the error banner; inline errors via `aria-describedby`).
- Tap targets ≥ 44px (pills are 40px tall + 8px gap; give them 44px on touch via `@media (pointer: coarse)`).
- Contrast: error red and all text tokens pass 4.5:1 on `--c-bg`.

## 8. SEO

- `<title>`: `Contact Kirill Vosk — Power BI & Fabric Consultant | VOSK`
- `meta description`: "Tell me about your Power BI, Microsoft Fabric, data engineering or n8n automation project. The first call is free; I reply within [24 hours]."
- Canonical `https://vosk.dev/contact`. **Strip `?from=`, `?sent=` and `?error=` from the canonical**, and add `noindex` to `?sent=1` and `?error=1` responses.
- JSON-LD: `seo/jsonld-contact.json` (ContactPage → the same Person `@id` as `/about`).

## 9. Analytics (after consent)

| Event | Params |
|---|---|
| `contact_view` | `from` (slug or "none") |
| `contact_topic` | `topic` |
| `contact_submit` | `topic`, `budget`, `from`, `has_name` (no email or message text) |
| `contact_sent` | same params; **the key conversion** |
| `contact_error` | `type`: `validation` \| `server` \| `rate_limited` |
| `email_copy` | — |
| `calendar_click` | — |

## 10. Acceptance criteria

- [ ] At 1440×810 and 1280×720 the page fits without scroll; Send message is the only orange element; the header has no Message button.
- [ ] `/contact?from=pnl-suite` shows the chip, preselects the topic and prefills the message; ✕ clears the chip and the hidden `from`. `?from=<script>` shows nothing.
- [ ] Email and Message validate on blur and submit; the first invalid field gets focus; errors are read by screen readers.
- [ ] Sending → disabled button with "Sending…"; on success the sent state replaces the form, shows the entered email, and focus moves to its heading; "Send another message" resets the form.
- [ ] Server error and rate-limit banners keep the user's input.
- [ ] Works with JS disabled (POST + 303 redirect to the sent state).
- [ ] The honeypot, the minimum fill time and the rate limit block bots (see the API doc); no captcha is shown to humans.
- [ ] The owner receives the email with all fields + `from` + topic + budget; the sender receives a copy.
- [ ] The Copy button copies the address and shows "Copied"; the calendar row is hidden when no URL is configured.
- [ ] Canonical has no query string; `?sent`/`?error` are `noindex`.
- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility 100, SEO 100.
- [ ] The build fails if `[bracketed]` placeholders remain in production content.
