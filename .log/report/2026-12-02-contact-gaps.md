# /contact redesign — owner gaps (2026-12-02)

The handoff bundle (`.log/report/page - contact/`) left these as `[placeholders]` or asked for facts the site does not
hold. None was invented. What the page does until each is filled, and where to fill it:

| # | Gap | Bundle placeholder | What the page does now | Where to set it |
|---|---|---|---|---|
| 1 | ~~**Reply time**~~ **Filled 12-02 (round 4): "within a few hours"** (owner) | `[24 hours]` in the lede, step 1, the sent view, the meta description and the visitor's email | Said in exactly those five places: "I reply within a few hours." (lede, step 1), "I'll reply to {email} within a few hours." (sent view), "; I reply within a few hours." (meta description), "Thanks for writing. I reply within a few hours." (visitor's email). Nowhere else on the site | `contact.replyTime` in `src/lib/contact.ts` (moved from `siteConfig.replyTime`, which nothing reads now) |
| 2 | **Booking calendar URL** | `[Booking calendar URL, or null to hide the row]` | The "Book a free 30-min call" row is not rendered | `siteConfig.bookingUrl`; the row appears with `calendar_click` tracking |
| 3 | **Call length** | none, but the bundle says "30-min" / "30-minute"; the old page's (hidden) button said "Book a 20-minute call" | Step 2 is the owner's "We schedule a free call." since 12-02 (no length). Only the hidden booking row still says "Book a free 30-min call" | Confirm 30 or 20 minutes before a booking link goes in; the copy is `src/lib/contact.ts` |
| 4 | **Languages** (JSON-LD `availableLanguage`) | `{{languages}}` | Kept `["en"]`, the site's one language, as before the redesign | `contactGraph` in `src/lib/structured-data.ts` (same gap as /about's `languages`) |
| 5 | ~~**Availability switch**~~ **Moot 12-02 (round 4)** | "from the same site-wide flag as About/Showcase; hidden when false" | "Available for new projects" removed from /contact (owner); the footer's "Available" is the only one | nothing |

Filled from the site, not gaps: LinkedIn (`siteConfig.social.linkedin`), the email (`siteConfig.contactEmail`), the
case-study titles map (generated from `src/lib/work.ts` by `src/lib/contact-showcases.ts`).

## Decisions that differ from the bundle (for the owner to confirm)

- **Send message is black, not orange.** The owner's rule (11-26, CLAUDE.md "Buttons") keeps the contact form's Send
  black; it uses the shared `.cta` class (+ `.lg`). The spec's "Send message is the only orange element" fails on purpose.
- **The header still shows "Message" on /contact.** The nav is another agent's file; the spec wants it hidden on this
  page (it points to itself).
- **The visitor's copy does not quote their message or greet them by name.** The 11-25 audit removed the echo: the form
  takes any address, so an echo lets a stranger mail their own text to anyone from this domain. The sent view says "A
  confirmation is on its way to you" instead of "A copy of your message is on its way to you".
- **No country or user agent in the owner's email.** The contract asks for them "if available"; /privacy does not list
  them for the contact form, so they were left out (the privacy item was updated for name, topic, budget and the case
  study).
- **No `?sent=1` / `?error=1` URLs.** The page stays static; without JS the browser POSTs to /contact and gets the
  result rendered in the response (sent view, or the form filled in with its errors). A 303 to `?sent=1` would need a
  server-rendered page to show the sent state without JS. So there is nothing to `noindex`; the canonical is `/contact`.
- **`?from=about` (and any non-showcase slug)** shows no chip but still reaches the owner's email as "From: about"
  (the 12-02 lead-source decision), where the contract says to drop unknown slugs.

## Round 4 (owner, 2026-12-02)

- Topic pills: Microsoft Fabric, Power BI report, Custom web report, Data engineering, Git & CI/CD, n8n automation, AI
  agent & chat with data, Not sure yet (8; Fabric first and "Git & CI/CD" / "AI agents & chat with data" in the owner's
  /about wording). The old value `ai-chat` is refused now; a showcase's web report preselects "Custom web report".
- A pill fills the message with a 2–4 line request template while the message is empty or still a template.
- "What happens next" = the owner's four steps; the bold block under them: "Super speedy shipping, high-quality
  results." + the delivery times from the /about pop-up and the pipeline from the /about "Git & CI/CD" point.

## Round 5 (owner, 2026-12-02)

- The send button is "Message" (was "Send message"), orange with the glare: the shared `.cta .flare` Contact button.
  CLAUDE.md "Buttons" updated to match (it said the contact form's send was black).
- Every pill puts a whole message in the body, sendable with only an email: "Hi Kirill, I need a Power BI report. Can we
  set up a quick call to talk it through?" (owner's example), the same shape for the other seven. No "…" blanks.
- New ninth pill "Other" (value `other`, last): its template "Hey, I'd like to ask about: " puts the caret after the
  colon when picked by mouse or touch (arrow keys through the pills do not pull focus). Sent untouched it is refused,
  in the browser and by the Server Action: "Tell me what it's about."
- The `?from=` case-study prefill is now a whole message too: "Hi Kirill, I saw the {title} demo and I'd like something
  like it. Can we set up a quick call to talk it through?" (was "I saw the {title} demo. " with the caret after it).
- "Other ways" sits on the "Contact" eyebrow's line on desktop (the aside's 32px / 20px top padding removed).
- To fit nine pills in two rows, the pill side padding is 12px from 1024px up (16px on phones and tablets).
- **Open, not mine to edit:** /privacy's contact-form item still says "Sent only when you press Send."
  (`src/lib/i18n/en.ts`, privacy section): the button is "Message" now.

## Round 6 (owner, 2026-12-02)

- Every auto text (8 pills, "Other", the `?from=` case-study prefill) is its own: a greeting, what that client usually
  wants for the topic, and its own closing ask; no two share a first or a last sentence (`contact.test.ts`). No prices,
  no facts about the visitor. "Other" is unchanged without a name.
- A Name that is not blank goes into the auto text ("Hi Kirill, Josh here. …", trimmed, one line, no `<>`, at most 60
  characters). Typing or clearing the name re-renders a body nobody touched; an edited body is kept. The bare "Other"
  opening is refused with any name in it.
- The /contact aside's "Copy" label (`contact.aside.copy`) is gone: the address itself copies (other agent's change).
- The footer's "Available" no longer has the glare across the word; the green dot still blinks.
