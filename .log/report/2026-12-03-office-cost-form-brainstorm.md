# Office cost: a web form for the try-it (decision brief, 2026-12-03)

For the owner. Nothing is built or changed. Read: `docs/office-cost/README.md`, `data/office-cost/sql/` 001–005,
`src/app/api/office-cost/`, `src/lib/office-cost/`, `src/components/office-cost/office-cost-app.tsx`, the live chat's
limits and cookie (`src/lib/livechat/`), the Tidewell webhook (`src/lib/ceo-digest/`), `data/n8n/office-cost.json`, and
today's security review (`.log/report/2026-12-03-office-cost-security-review.md`).

**The ask:** open a form, type a few counts and a comment, Send, get an answer, see the lines in the live report, keep
them 24 hours. The emailed Excel route stays as it is.

## Three facts from the code that shape every option

1. **Form lines cannot go into `revision_lines`.** The model is one accepted file per office and month, and
   `fn_ingest_revision` replaces the earlier one. A 5-line form sent that way would wipe a visitor's emailed 876-line
   count for OF03 and leave ~870 lines `not_counted`, and the next visitor would wipe that. Form entries need a small
   table of their own, shown *on top of* the report, never merged into the registry.
2. **A JSON form removes the review's two HIGH findings for this route.** No Excel parser (finding 1) and no reply
   email (finding 2). It keeps the other three lessons: a daily cap that strangers can use up (3), visitor text on the
   site (5), requests that skip the CDN (6).
3. **The site's login cannot write and cannot run any `fn_*`.** `office_cost_reader` is read-only by rule. Someone else
   has to do the write: n8n, or a new login.

## Options for the write path

| | A. Site > n8n webhook > `fn_form_submit` | B. Site > new narrow login > `fn_form_submit` | C. Nothing stored on the server |
|---|---|---|---|
| How | The site's route checks the input and POSTs it, server to server with a secret, to a second n8n webhook. A small new n8n flow calls one new function as `office_cost_n8n` and answers in the same request. | The site calls the same function itself, as a new login `office_cost_form` that can run two functions and touch no table. n8n is not involved. | The browser loads OF03's book stock (a cached read) and compares it itself. Lines live in the browser for 24 hours. |
| What the visitor sees | The answer in 1–3 s, with a true "n8n ran this" trace. Lines kept 24 h, visible after a reload. | The same answer in ~0.3 s. No n8n in it, so the page cannot say the workflow ran. | The same verdicts, instantly. Gone if they switch browser. The comment goes nowhere. |
| Abuse surface | One POST route; one more public n8n URL (refused without the secret); one small table. If n8n is down the form has no server answer (see the fallback below). | One POST route; one small table; a write-capable login in Vercel. | None new: reads only. |
| Leak worst case | The webhook secret: a caller skips the site's per-IP limit, but the SQL daily cap still holds. | The login: the same, and it is a database login. | Nothing to leak. |
| Storage worst case | ~300 rows of about 1 KB: under 1 MB live, allow 2 MB with dead rows. | The same. | 0. |
| CLAUDE.md change | Stack: "one n8n webhook" becomes two (`N8N_OFFICE_COST_WEBHOOK_URL` / `_SECRET`). Supabase table row: the reader may run one read function; visitor entries live 24 h. | Stack: a second write login beside `livechat_app`. Same Supabase row note. | None. |
| Build | SQL + small n8n flow + route + form + overlay. About 2 days. | No n8n flow. About 1.5 days. | No SQL, no n8n. About 1 day. |
| Undo | Low: switch the caller to B, or drop the table. | Low. | Low. |

A fourth idea, **entries visible to every visitor in the shared report**, is ruled out: fact 1 above, plus one visitor's
comment or a silly quantity would be published on vosk.dev for all (the review's finding 5, made worse).

## Recommendation: A, private to the visitor, with C as its built-in fallback

- **A** because this page sells an n8n workflow: the answer really comes from n8n, and Vercel gets no new database
  login. It is the Tidewell pattern (one webhook URL + secret, server to server), already agreed once.
- **Private:** a visitor sees only their own lines. Nobody else ever sees them or the comment. This removes the
  defacement risk entirely and means the shared report and its CDN cache are untouched.
- **C as the fallback:** the form already has the book stock in the browser for the pick-list. If n8n is slow, down, or
  the daily cap is used up, the browser shows the same verdicts with one line: "Shown but not saved: the demo's storage
  is full for today." A stranger who burns the cap (finding 3) locks nobody out.
- `fn_form_submit` does every check itself, so moving from A to B later is only a change of who calls it.

### The controls, concretely

**Input (checked three times: browser, site route with Zod `.strict()`, and the SQL function):**

| Field | Rule |
|---|---|
| Office, month | Not inputs. Fixed to OF03 and the open month (Nov 2026), as in the Excel try-it. The server ignores anything sent. |
| Lines | 1 to 8. No SKU twice. |
| SKU | Picked from OF03's book list for the open month (~876 SKUs, type to search). The function refuses any SKU not in that list. |
| Counted qty | Whole number, 0 to 99,999. |
| Damaged qty | Whole number, 0 to counted qty. Optional. |
| Comment | One per entry, optional, at most 200 characters. Control, zero-width and right-to-left characters stripped (the live chat's `cleanText` rule), line breaks to spaces. |
| Email address | **None.** An address field would let anyone make the demo mail a stranger (finding 2). The answer is on screen. |
| Request | JSON only, body at most 4 KB, `Origin` must be the site, POST only, any query string is a 404. |

**Rate limits, with no new store:** counted inside `fn_form_submit` from the entries table, under an advisory lock (the
live chat's pattern, so every Vercel instance sees one number):
- per IP hash: 10 entries in 24 hours, and at least 5 seconds apart (the IP is hashed with `CHAT_IP_HASH_SALT`, already
  in Vercel; the raw IP is never stored);
- whole site: 300 entries in 24 hours, separate from the Excel route's 200 so neither can starve the other;
- over a limit: nothing is written, and the visitor gets the fallback answer, not an error;
- in front of it, the route's usual in-memory limiter (20 POSTs per IP per 10 minutes) as a cheap first filter.

**Bot friction that costs a person nothing:**
- a hidden honeypot field (filled means dropped silently);
- time to submit: the form's open time is sent, and under 3 seconds is treated as over the limit;
- the Send button is off until one count differs from what the form opened with or a line was added.
- **Turnstile stays in reserve.** It is a third-party script (Cloudflare) and would need your agreement, a CSP entry
  and a line in the privacy text. Add it only if the caps are hit by bots in practice.

**Visibility:** on the first accepted Send the response sets an httpOnly cookie with a random 32-byte token
(`__Host-` prefix, 24 hours, like the live chat's). The database keeps only its SHA-256. `GET /api/office-cost/mine`
returns that visitor's latest entry and nothing else. No token in a URL, so none in logs or referrers.

**24 hours, with `pg_cron` gone (three layers):**
1. the read function only returns entries younger than 24 hours, so an old one is never shown even if nothing deletes it;
2. every Send deletes entries older than 24 hours before it inserts (same lock);
3. the flow's existing daily 03:15 run also calls the purge, for quiet days.
- The new n8n flow must be set to **not save successful executions**, or the comments would sit in n8n's history past
  24 hours. The site's route never logs the body.

**Cache rule:**

| Route | Cache | Why |
|---|---|---|
| `months`, `month/<YYYY-MM>` (today's) | unchanged, CDN 30 s | Form entries never enter them. |
| `tryit` (new: OF03's book list for the open month: SKU, product, unit, unit cost, book qty) | CDN 1 day | Frozen reference data, ~10 KB gzipped. |
| `POST form`, `GET mine` (new) | `private, no-store` | Per visitor. Rate-limited; `mine` is one indexed lookup. |
| every GET | any query string answers 404 | The review's finding 6, applied to old and new routes. |

**Kept out of everything else:** form entries never reach the master Excel, the head-office email or the Files tab, so
the review's formula-injection warning has nothing to bite on.

## The flow, screen by screen

**1. The showcase page (still one screen).** The test line gains one step in front: "Type a count" (opens the form).
The five Excel steps stay as the second route. No new block on the page; the form is a pop-up on the shared Modal,
`#try`.

**2. The form pop-up.**

```
+--------------------------------------------------------------+
| Count a few items               Office OF03 · November 2026  |
| Change a count, add a comment, send. The workflow checks it  |
| against the CRM.                                             |
|                                                              |
| SKU / product             Unit   Book   Counted   Damaged    |
| SKU-00012  Copy paper A4  box     140   [ 140 ]   [  0 ]  x  |
| SKU-00077  HDMI cable 2m  pcs      36   [  36 ]   [  0 ]  x  |
| SKU-00101  ...            pcs      58   [  58 ]   [  0 ]  x  |
| + Add a line (up to 8)    [ search a SKU or product     ]    |
|                                                              |
| Comment (optional) [______________________________] 0/200    |
|                                                              |
| [ Send ]   Kept 24 hours. Only you see your lines.           |
+--------------------------------------------------------------+
```

- It opens with 5 lines already filled from the book, counted = book. The visitor only has to change a number: the
  shortest path to an answer is one edit and one click.
- Send is the only strong button. The comment and "Add a line" are quiet.
- Phone: each line becomes a two-row card (product; then book, counted, damaged).

**3. The answer, in the same pop-up (the form's place).**

```
| Checked by the n8n workflow in 1.4 s                         |
| Received > Checked > Compared with the CRM > Saved for 24 h  |
|                                                              |
| 2 of 5 lines differ from the book                 -$184.50   |
| SKU-00012  Copy paper A4   140 > 131   short 9    -$112.50   |
| SKU-00077  HDMI cable 2m    36 > 40    over 4      +$38.00   |
| SKU-00101  ...              58 > 58    match                 |
|                                                              |
| [ See it in the report ]        Change the counts            |
```

- Per line: match, short or over, the quantity and its cost, in the report's own words and colours.
- The trace is four fixed steps and the real total time n8n took. No invented per-step timings.
- A bad input (should the browser check be bypassed) names the line and the problem, as the email reply names a cell.
- Fallback wording: "Checked in your browser. Not saved: the demo is busy." Same table, no trace.

**4. "See it in the report."** Opens the web report (`#report`) on the open month. Above the tabs a band reads "Your
count: 5 lines, 2 differ, kept until 14:20 tomorrow", and a third tab **Your count (5)** joins **Discrepancies** and
**Files**, listing the visitor's lines in the Discrepancies columns with their comment under them. The shared numbers
(the office table, the category chart, the two existing tabs) do not change, and the band says so: "Only you see
these lines." A second Send replaces what is shown. After 24 hours the band and the tab are gone.

## Build plan (disjoint chunks; one agent each)

| # | Chunk | Files | Who |
|---|---|---|---|
| 1 | **SQL** `006-form.sql`: table `form_entries` (id, token hash, IP hash, lines as JSON, comment, received at), RLS on with no policy; `fn_form_submit(jsonb)` and `fn_form_purge()` for `office_cost_n8n`; `fn_form_mine(text)` (read-only) for `office_cost_reader`; the proofs on real rows; README section. Dry-run locally first, as 005 was. | `data/office-cost/sql/` | chef writes; **owner pastes it** in the SQL editor, then advisors (zero lints) |
| 2 | **n8n** new flow "Office cost form (public demo)": Webhook (header secret) > shape check > Postgres `fn_form_submit` > Respond; error output answers "busy". Add the purge call to the 03:15 run. Public copy via `scripts/n8n-export.ts`. | n8n; `data/n8n/` | agent builds it inactive; **owner** sets the header secret, turns off "save successful executions", activates |
| 3 | **Site, server**: `lib/office-cost/form.ts` (Zod schema, the pure verdict used by the fallback, the text cleaner), `form-config.ts` (the two env names), `POST form` and `GET mine` routes, the `tryit` artifact, the 404-on-query-string fix. | `src/lib/office-cost/`, `src/app/api/office-cost/` | nerd |
| 4 | **Site, UI**: the form pop-up and answer; the band and "Your count" tab in the report; the test line's new first step and its copy. | `src/components/office-cost/`, `src/components/showcase/`, `src/lib/work.ts`, `src/lib/showcase-pages.ts` | nerd, after 3's types exist |
| 5 | **Tests**: the schema and cleaner (bad shapes, 9 lines, a duplicate SKU, bidi text), the verdict against the SQL's rule, the route (Origin, size, honeypot, limiter, fallback when the webhook fails), SQL in PGlite (caps, purge, a stranger's token reads nothing). Then a headless check: the page still fits 1440×900, 1280×800, 1366×768. | tests beside each file | hunter |
| 6 | **Owner, last**: two Vercel env values (webhook URL and secret); agree the CLAUDE.md amendment; one line in the privacy text if wanted; one real Send on the preview deploy before it goes live. | Vercel, CLAUDE.md | owner |

Order: 1 and 3 can start together; 2 needs 1 applied; 4 needs 3; 5 runs beside each. The form shows only when both
env values are set, so everything can ship dark.

## Not checked

- No n8n flow was read live and nothing was run; the n8n node list comes from `data/n8n/office-cost.json`.
- The 1–3 s for the n8n round trip is an estimate, not a measurement. The review notes the flow's real database call
  has never run through n8n; chunk 2 inherits that risk, hence the real Send in step 6.
- The storage figure is arithmetic (300 rows × ~1 KB), not a measurement.
- Whether Vercel's firewall on this plan offers a rate-limit rule for the POST route was not looked up; the design does
  not depend on it.
- The sample SKU names and prices in the sketches are placeholders, not the real products.

## Questions for the owner

1. **A, B or C?** A is recommended. C is the choice if you want zero writes and no rule change, at the price of "n8n
   ran this" not being true for the form.
2. **Private lines** (recommended), or do you want form entries visible to all visitors? The second needs a different
   data model and puts visitor numbers on the public report.
3. **Office:** fixed to OF03 (recommended, same as the Excel try-it), or a pick-list of all 12?
4. **Caps:** 8 lines, 200-character comment, 10 entries a day per visitor, 300 a day in all. Change any?
5. **Cookie and privacy text:** the form sets one 24-hour functional cookie and stores a comment and an IP hash for 24
   hours. Add a line to the privacy text?
6. **Turnstile:** agreed as a reserve to switch on if bots hit the caps, or never?
7. **Do the review's fixes first?** The form does not depend on them, but the 404-on-query-string fix and the bidi
   strip are in this plan anyway; the n8n email fixes (Range, reply budget) are separate work.
