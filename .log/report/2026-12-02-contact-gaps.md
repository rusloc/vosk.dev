# /contact redesign — owner gaps (2026-12-02)

The handoff bundle (`.log/report/page - contact/`) left these as `[placeholders]` or asked for facts the site does not
hold. None was invented. What the page does until each is filled, and where to fill it:

| # | Gap | Bundle placeholder | What the page does now | Where to set it |
|---|---|---|---|---|
| 1 | **Reply time** | `[24 hours]` in the lede, step 1, the sent view, the meta description and the visitor's email | Left out everywhere: "The first call is free. Tell me what you report on today and where it hurts." (no reply sentence); "I reply with a few questions."; "I'll reply to {email}."; the email says "I'll get back to you personally." | `siteConfig.replyTime` in `src/lib/site.ts` (e.g. `"one working day"`): every line picks it up, no other edit |
| 2 | **Booking calendar URL** | `[Booking calendar URL, or null to hide the row]` | The "Book a free 30-min call" row is not rendered | `siteConfig.bookingUrl`; the row appears with `calendar_click` tracking |
| 3 | **Call length** | none, but the bundle says "30-min" / "30-minute"; the old page's (hidden) button said "Book a 20-minute call" | Kept the bundle's "A free 30-minute call…" in step 2 (the first call is free per /services "Initial consulting") | Confirm 30 or 20 minutes; the copy is `src/lib/contact.ts` |
| 4 | **Languages** (JSON-LD `availableLanguage`) | `{{languages}}` | Kept `["en"]`, the site's one language, as before the redesign | `contactGraph` in `src/lib/structured-data.ts` (same gap as /about's `languages`) |
| 5 | **Availability switch** | "from the same site-wide flag as About/Showcase; hidden when false" | No such flag exists (the footer always says "Available"), so "Available for new projects" always shows | Add a flag to `siteConfig` if it should ever turn off |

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
