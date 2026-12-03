# Intro video script (YouTube)

_2026-12-03, amended with the owner's decisions · public on YouTube, English only; the link also goes out in personal
messages and emails · scenes recorded first, the voice-over scripted and laid on afterwards · ~1:40, ~245 words spoken_

**Owner's decisions (12-03):** no client names or logos anywhere · no prices · public · English only · four demo
scenes: the cash flow demo, the company data chat (ceo-digest), the Foundry supplier inbox, the invoice PDF parser.

## The pitch

One line, the owner's own from the home page: **From raw data to live data that you can see and chat with.**

Who it is for: teams on Power BI or moving to Microsoft Fabric, and small and mid-size companies with routine work worth
automating.

Three solutions and one way of working, each shown on a live demo:

1. **Microsoft Fabric & Power BI** (scene 2, cash flow demo). Pipelines, models and reports, in Power BI or as a web
   report, every figure reconciled.
2. **AI agents & chat with data** (scenes 3 and 4, company data chat and Foundry supplier inbox). The AI calls metrics
   defined once instead of writing SQL, so made-up numbers drop to nearly zero; proof: 211 of 222 test questions right.
   An agent on Microsoft Foundry reads emails and PDFs and flags what needs a person.
3. **n8n automation** (scenes 3 and 5, the report by email and the invoice PDF parser). Routine work done by a workflow.
4. **Git & CI/CD** (said over scene 2). Versioned, shipped through a pipeline, nothing edited by hand in production.

The close: small fixes in hours, bigger builds in days, first call free, a rough solution right away.

## Scenes and voice-over

Record the scenes first, at roughly the lengths below; then record or generate the voice-over and trim each scene to
its line. At a calm pace the words fit the lengths given (about 2.5 words a second).

| # | Scene length | Record this | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:13 (13 s, 33 words) | vosk.dev home page: the hero, the cursor moves to "Showcase" and opens /work (the grid, scrolled slowly). **Not /about**: it carries the client logos. | Hi, I'm Kirill. Microsoft Fabric and Power BI consultant and data engineer. I also build AI agents and n8n automations. 8+ years of data and BI work for online stores, mining, finance and logistics. |
| 2 | 0:13–0:33 (20 s, 50 words) | https://vosk.dev/work/cash-flow-demo: open the **Power BI** report, click through the statement; switch to **Web report**, drill from a figure down to one payment. | Here's a cash flow report, in Power BI and as a web report. From the statement down to every single payment, each figure reconciled to the cent. I build the whole thing: pipelines, models, reports. All of it in Git, shipped through a pipeline, nothing edited by hand in production. |
| 3 | 0:33–0:53 (20 s, 52 words) | https://vosk.dev/work/ceo-digest: open the chat, type a question (e.g. top 5 clients by revenue this quarter), the answer appears; ask to email it; cut to the email arriving in the inbox. | Next, a chat with a company's data. Ask in plain words, get the figures. The AI doesn't write SQL, it only calls metrics defined once, so made-up numbers drop to nearly zero. My chat demos got 211 of 222 test questions right. Need it as a report? An n8n workflow emails it to you. |
| 4 | 0:53–1:08 (15 s, 36 words) | The Foundry demo (`/work/supplier-inbox`): **Agent run**, pick the bank-detail scam email, watch triage, the fields read from the PDF and the flags; then **Ask the inbox**, one question with its sources. | This one runs on Microsoft Foundry. An AI agent reads a distributor's supplier emails and PDFs, checks invoices against quotes and flags what needs a person: an overcharge, a duplicate, a late order, a bank-detail scam. |
| 5 | 1:08–1:22 (14 s, 36 words) | https://vosk.dev/work/invoice-pdf-parser: download a sample invoice, email it to the demo inbox, the reply arrives, open the Google Sheet with the new row. | And smaller automations, like this one. Email a PDF invoice, n8n reads it with AI, checks the sums and adds it as a row in a Google Sheet. You can try it yourself on the site. |
| 6 | 1:22–1:37 (15 s, 38 words) | /work grid once more, then /contact (the form and "What happens next"). End card: vosk.dev. | Small fixes ship in hours, bigger builds in days. The first call is free: I look at what you have and suggest a rough solution right away. All demos are live on vosk.dev, links below. |

**Before recording:**
- Scene 4 needs the supplier inbox page switched on. Today it is hidden (`SUPPLIER_INBOX_ENABLED` unset, `/work/supplier-inbox`
  answers 404) and its replay still runs on the answer key, not on recorded Foundry runs. Record it last, after Today 1
  (models deployed, first runs recorded), or from a local build with the flag on.
- Scene 3's "211 of 222" is the score of the four report chats (the owner's chosen proof, 11-17), not of this chat; the
  line says "my chat demos", which is true. No caption with the number over this scene.
- Make sure no client name shows in any frame: avoid /about (logos), and the freight and mining cards on /work show
  anonymised names only (check before recording).

Checked with the text-writer slop check: no em dashes, no straw-man contrasts, no stock phrases. The only flags are short,
choppy sentences, which the owner's voice notes ask for.

## Stack and wording

What the voice-over says, and where each claim comes from:

| Said | Exactly as | Source |
|---|---|---|
| Role | "Microsoft Fabric and Power BI consultant and data engineer", "AI agents and n8n automations". Never "freelancer". | /about subtitle (`lib/about.ts`) |
| Experience | "8+ years", online stores, mining, finance, logistics (industries, no client names) | /about first point |
| Cash flow report | Power BI and web report, statement down to each payment, reconciled to the cent | `work.ts` cash-flow-demo |
| Git & CI/CD | in Git, shipped through a pipeline, nothing edited by hand in production | /about |
| Data chat | plain words, metrics defined once, no SQL written by the AI, "nearly zero" made-up numbers (never "zero"), report emailed by n8n | `work.ts` ceo-digest, owner 11-17 |
| Proof | 211 of 222 test questions right | owner 11-17 (`owner-voice.md`) |
| Foundry agent | supplier emails and PDFs, invoices against quotes, overcharge, duplicate, late order, bank-detail scam | `work.ts` supplier-inbox |
| Invoice parser | PDF by email, read with AI, sums checked, a row in a Google Sheet, try it yourself | `work.ts` invoice-pdf-parser |
| Speed | small from 6 hours, medium from 3 business days, large from 1 business week (said as "hours" / "days") | `lib/pricing.ts` |
| First call | free, a rough solution right away | /contact "What happens next" |

Left out on purpose: client names and logos, prices, certifications, the web report stack (Custom JS, Cube), model names.

## YouTube (public) and the message

**Title:** Microsoft Fabric & Power BI consultant: 4 live demos in under 2 minutes

**Description:**

> I'm Kirill, a Microsoft Fabric & Power BI consultant and data engineer. I also build AI agents and n8n automations.
> From raw data to live data that you can see and chat with.
>
> 0:00 Intro
> 0:13 Cash flow report in Power BI and as a web report
> 0:33 Chat with company data, report emailed by n8n
> 0:53 AI agent on Microsoft Foundry for a supplier inbox
> 1:08 Invoice PDF parser with n8n
> 1:22 How to start
>
> All demos: https://vosk.dev/work
> Services: https://vosk.dev/services
> Contact: https://vosk.dev/contact
> LinkedIn: (the profile link)

Chapter times follow the scene table; adjust them to the final cut.

**Line to send with the link** (message or email):

> Hi {name}, here's a short intro of what I build, four live demos in under two minutes: {YouTube link}. If any of it
> fits what you're working on, just reply here.

## Open

1. Once the channel exists, its URL goes into `siteConfig.social.youtube` (open call 1 of 12-02), and the site's YouTube
   link points to it.
2. Voice: your own recording or a generated voice? The script reads the same either way; a generated voice may need
   "8+" written as "eight plus" and "vosk.dev" as "vosk dot dev".
