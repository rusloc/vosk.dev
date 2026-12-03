# Office cost: security and abuse review (2026-12-03)

Scope: the live public demo. A visitor emails `office-cost-revision-*.xlsx` to the demo inbox. The "Demo inbox router"
(`NEWtvOtSGRoE3XK2`) hands it to "Office cost revision (public demo)" (`WvqlqQUoUOSgynbB`), which runs
`office_cost_demo.fn_ingest_revision` as `office_cost_n8n`. The site reads the data as `office_cost_reader` through
`/api/office-cost/*`.

Read: both workflows (n8n MCP, read-only), `data/n8n/office-cost.json`, `data/office-cost/sql/001–005`,
`src/app/api/office-cost/`, `src/lib/office-cost/`, `src/components/office-cost/office-cost-app.tsx` and
`src/lib/report-data/`. Nothing was changed. No email was sent, no workflow was run, and no DDL ran. On Supabase only
reads ran.

How it was tested:
- **PGlite** ran 001–005 with the real offices, products and CRM rows (Oct and Nov 2026). Every attack called
  `fn_ingest_revision` as `office_cost_n8n`.
- **SheetJS 0.20.2**, the version n8n uses, parsed crafted files with the Extract From File settings of the flow
  (`sheetName: Revision`, `headerRow: false`, `includeEmptyCells: true`, `rawData: true`, so `sheet_to_json(ws,
  {header: 1, defval: ''})`). The line loop of "Check the revision file" ran on the output.
- **16 GETs** went to vosk.dev.
- **One read-only SQL query** ran on the project: database size, which parts of 005 are applied, role settings and
  recent files.

The scripts are in the session scratchpad (`oc-sec/scripts/`). It is temporary and is not part of the repo.

State on 2026-12-03:
- 005 is applied to both functions.
- No try-it file has come in yet (Nov 2026 lists 0 files).
- The database is 385 MB, and the schema is 82 MB with its indexes.
- All three logins are enabled. `office_cost_n8n` has `statement_timeout` 30 s and a connection limit of 5.

## Findings, ranked

### 1. HIGH: a 6 KB attachment can crash n8n (memory bomb in Extract From File). Simulated.

**Worst case:** someone emails a revision file whose `Revision` sheet has one cell at `XFD1048576`, or a
`<dimension ref="A1:XFD1048576"/>`. The file is 5.8 KB. Because `includeEmptyCells` is on, `sheet_to_json` builds the
whole grid: 1,048,576 rows × 16,384 cells. Extract From File runs in the n8n main process, so the instance runs out of
memory, or blocks its event loop for minutes. Every demo on n8n.vosk.dev stops with it, including the Tidewell email
webhook. The attack can be repeated from rotating senders.

Measured with SheetJS 0.20.2, on files that the router and the flow accept by name and size:

| Crafted file | Bytes | What `sheet_to_json` built | Time | Peak RSS |
|---|---:|---|---:|---:|
| real sample (`…-OF03-2026-11-filled.xlsx`) | 42,536 | 883 rows × 8 | 5 ms | 97 MB |
| far cell `XFD1000` | 5,804 | 1,000 × 16,384 = 16.4 M cells | 6.4 s | 1,008 MB |
| far cell `XFD10000` | 5,805 | 164 M cells | 68.5 s | 2,348 MB |
| far cell `XFD1048576` | 5,808 | n/a | n/a | **crashed** a 1 GB heap (`JavaScript heap out of memory`) |
| SpreadsheetML 2003 **text** file renamed `.xlsx`, sheet `Revision`, cell at row 20,000 col 16,384 | 399 | range `A1:XFD20000` (SheetJS reads the format from the content, not the name) | n/a | same blow-up |
| one 250 MB string in an unread cell (deflates at ~1000:1) | 248,897 | `XLSX.read` itself | 2.1 s | 1,579 MB |
| 100,000 real rows | 821,609 | 100,008 n8n items, all stored in the execution data | 0.9 s | 279 MB |

**Fix:** the steps fit together, and the first one is enough to stop the grid bomb.
1. **Extract From File: set the `Range` option to `A1:H2010`.** Simulated: every range bomb above then reads in about
   11 ms, with 81 MB RSS and 2,010 rows. A real file has at most 1,000 SKU rows, which end by row 1,007.
2. **"Pick the revision file": refuse an attachment that is not a small zip.** Read the attachment with
   `await this.helpers.getBinaryDataBuffer(0, key)`, then require all of these:
   - its first 4 bytes are `PK\x03\x04`;
   - its size is ≤ 150 KB (a real file is ~40 KB);
   - its central directory has ≤ 40 entries;
   - the declared uncompressed sizes add up to ≤ 2 MB (a real file is ~290 KB).

   This check needs no zlib: the sizes are plain integers in the zip directory. It stops honest bombs and
   non-zip formats. **It does not stop a file that lies about its sizes.** Simulated: SheetJS read a file whose
   declared sizes were all set to 1,000 bytes without complaint. So the 150 KB cap is the hard bound on the ratio
   bomb (≤ ~150 MB of XML, roughly 1 GB RSS at worst).

   The proposed check (also in `oc-sec/scripts/zipcheck.js`):

   ```js
   const zipOk = (b) => {
     if (!b || b.length > 150 * 1024 || b.readUInt32LE(0) !== 0x04034b50) return false;
     const e = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (e < 0) return false;
     const n = b.readUInt16LE(e + 10); let p = b.readUInt32LE(e + 16), total = 0; if (n > 40) return false;
     for (let i = 0; i < n; i++) {
       if (b.readUInt32LE(p) !== 0x02014b50) return false;
       total += b.readUInt32LE(p + 24);
       p += 46 + b.readUInt16LE(p + 28) + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
     }
     return total <= 2e6;
   };
   ```

3. **"Under 5 MB?": lower the limit to about 300 KB** (`307200`). It measures the whole email, and a real email with
   a 40 KB file is ~60–70 KB.
4. **The real bound, a server config change:** allow the builtin with `NODE_FUNCTION_ALLOW_BUILTIN=zlib`. Then inflate
   each entry with `zlib.inflateRawSync(data, { maxOutputLength: 4e6 })` in the Code node. That also removes the
   "no zlib" blocker that keeps the PivotTable master out of n8n (the sticky note on the flow).

### 2. HIGH: the demo inbox works as a reflector, and the shared Gmail account can be suspended. Reasoned, not tested (no email may be sent).

**Worst case:** attackers send revision files with a forged `From:`, one victim per address. Every outcome gets a reply
from n8n.opc@gmail.com: rejected, accepted, and **flood-guard rejections too**. The reply keeps the attacker's
subject line and quotes the attacker's file name, up to 200 characters. Nothing caps replies across all senders.
- The router polls at most 15 emails a minute and allows each sender 10 emails a day, but sender addresses are free to
  rotate.
- The SQL limit of 200 files a day **does not cap replies**: past it the flow still sends "The demo has reached its
  limit" to each new address.
- The router's "Limit reached" and "too many attachments" notices reflect the same way.

A free Gmail account can send about 500 emails a day. Hitting that limit, or collecting spam complaints from
backscatter victims, suspends sending for the demo inbox or disables the account. That stops every n8n demo (invoice
parser, email parser, Tidewell digest, office cost).

Two things limit this today:
- The router polls only `in:inbox`, so forged mail that Gmail puts in spam is never seen.
- Domains that publish DMARC `p=reject` cannot be forged.

Many victim domains publish neither, so the reflector still works.

**Fix:**
1. Reply only to a **verified** sender (DMARC pass aligned to the From domain; see finding 4). Mark other mail read and
   send nothing, in the router and in this flow.
2. Add a **global reply budget** in the router's static data, for example 150 a day for all routes, after which mail is
   only marked read.
3. Send no reply for a flood-guard rejection (`submission_id` null) after the first notice to that sender.
4. Skip mail with `Auto-Submitted` other than `no`, or with `Precedence: bulk/list/junk`. This also stops auto-reply
   loops.
5. Clean the file name to `[A-Za-z0-9 ._()-]` in "Pick the revision file" before it is echoed.

### 3. MEDIUM: rotating senders uses up the 200-a-day limit and locks out real testers. Simulated.

**Worst case:** one Gmail account with plus-addresses (`a+1@gmail.com`, `a+2@…`), a catch-all domain or forged senders
sends about 200 bad files. Every real visitor then gets "The demo has reached its limit of files for today" for up to
24 hours.
- Simulated in PGlite: 184 attacker files filled the window (16 test files were already in it). They took 190 ms of
  database time in total. The next real tester was refused. A tester 25 hours later was accepted again.
- The router's limit of 10 per sender and the SQL limit of 5 per sender both key on the exact lower-cased address, so
  rotation costs nothing. At 15 emails a minute, filling the limit takes about 14 minutes.

**Fix:** in `fn_ingest_revision`, change the flood-guard count:
- count by a **normalised** address: drop the `+tag`, and the dots for gmail.com and googlemail.com;
- add a **per-domain** limit (for example 20 a day) for domains other than the big free-mail providers;
- once finding 2 is in place, count only verified senders.

Optional: keep a share of the 200 (for example 50) for senders seen for the first time in 7 days.

### 4. MEDIUM (latent today): sender verification can be bypassed and is not enforced in SQL. Part simulated.

The `verified` check in "Pick the revision file" matches substrings of one `authentication-results` header:
- **DKIM prefix trick:** `dkim=pass header.i=@example.com.attacker.net` contains `header.i=@example.com`.
- **SPF prefix trick:** `smtp.mailfrom=manager@example.com.attacker.net` contains `smtp.mailfrom=manager@example.com`.
- The `dmarc=pass` test and the `header.from=` test are two independent substrings.
- The header comes from mailparser's map, which keeps one value per name. It may be a sender-supplied
  `Authentication-Results` lower in the message rather than Gmail's own at the top. This is reasoned, not confirmed on
  real mail.
- `verified` never reaches the database. Simulated: a spoofed OF05 manager address, with the flow's "could not verify"
  error, is stored **attributed to OF05**, and OF05 Nov turns from `missing` to `rejected`. If the n8n check is
  bypassed, the same file is **accepted as OF05's count** and OF05 reads `sent`.

**Why it is latent:** the 12 manager addresses are on `example.com`, which publishes
`v=DMARC1;p=reject;sp=reject;adkim=s;aspf=s` and `v=spf1 -all` (checked in DNS). Gmail rejects forged example.com mail
before it reaches the inbox. The check matters as soon as an office address is on a real domain, and it is the pattern a
client would copy.

**Fix:**
1. Work out `verified` in the router's "Pick the flow" from the Gmail API `payload.headers`, which keep the original
   order. Take the **first** `Authentication-Results` header, require the authserv-id `mx.google.com`, split it on `;`,
   and require a `dmarc=pass` result whose `header.from=` token **equals** the From domain. Pass `verified` on to the
   sub-flows.
2. Send `"sender_verified": true|false` in the payload.
3. In SQL, treat an unverified sender as a stranger:
   `elsif (v_sender <> lower(v_manager) or p->'sender_verified' is distinct from 'true'::jsonb) and v_office <> c_tryit_office then v_foreign := true;`

### 5. MEDIUM-LOW: visitor text is published on vosk.dev. Simulated (storage); XSS reasoned from the code.

**Worst case:** for 30 days the public Files tab of the open month shows text a visitor chose, served from vosk.dev:
- a file name, up to 80 characters;
- an unknown office code inside an error, for example `Office code "VISIT EVIL.COM NOW" is not known.`, up to 240
  characters;
- right-to-left override characters (U+202E), which reorder what a reader sees.

A file with an **unknown** office code and the open month is stored with `office_id` null and `month` = Nov 2026, so it
is listed. Simulated in PGlite.

There is no XSS: the page renders these values as React text nodes (`office-cost-app.tsx` lines 664 and 689), and the
codebase has no `dangerouslySetInnerHTML` for them. The reply email escapes them too (`esc()`).

**Fix:**
- In `src/lib/office-cost/shape.ts`, strip control and bidi characters in `clip()`:
  `/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g`.
- In the flow, clean the file name (finding 2).
- Optional: in SQL, quote at most 12 characters of a visitor's value in error texts.

### 6. LOW-MEDIUM: a query string skips the CDN cache and reaches the database. Simulated live (1 request).

- `GET /api/office-cost/month/2026-10?z=1` returned `X-Vercel-Cache: MISS`, so the database was queried. A cold read
  of that month took **4.7 s**, which matches the slow group query described in the README.
- Without a query string the same URL is a CDN `HIT`.
- The route's limiter allows 120 requests per IP per 10 minutes, and it is counted per serverless instance in memory.
  A distributed client can keep the reader's 30 connections busy and load the shared free-plan database that every
  report uses.

**Fix:** in `route.ts`, before the limiter:

```ts
if (new URL(req.url).search) return new Response("Not found", { status: 404 });
```

Minor: a month outside the CRM span answers 502 (`month/2030-01`). A 404 would be cleaner.

### 7. LOW: storage growth at the caps. Simulated.

- The worst rejected file the flow can produce has 104 errors with 30-character quoted values. It stores in
  **4.7 KB**: errors 4,674 B, row 4,980 B.
- A fully random payload stores in 20.8 KB, but the Code node never sends one.
- At 200 files a day kept for 30 days, that is **~30 MB at most**, so about 415 MB in all (83 %). That is under the
  450 MB line.
- Accepted try-it files replace OF03's Nov lines: at most 1,000 live rows, plus dead rows that autovacuum reclaims.
- A purge after 31 days removed all 184 attacker rows (simulated).

**Fix (optional):** store at most 20 errors, since the site shows 20, and trim each problem to 160 characters
(`c_max_errors`, `left(…, 300)`).

### 8. LOW: n8n storage and load.

Without the Range fix, a 100,000-row sheet makes 100,000 items in one execution, and n8n saves them in its execution
data. Up to 15 emails a minute means up to 21,600 router runs a day.

**Fix:** finding 1, plus execution pruning on the server (`EXECUTIONS_DATA_PRUNE=true`, a short
`EXECUTIONS_DATA_MAX_AGE`). Optionally, save only failed runs for this flow.

### 9. LOW: the reader can read `revision_lines.comment` (up to 500 characters of visitor text).

The site never selects this column. **Fix (defence in depth):** a column grant on `revision_lines` without
`comment`, like the one on `submissions` without `sender`.

### Checked and found sound (simulated unless marked)

- **Injection through the jsonb payload: none.** 12 crafted payloads ran: quotes, `pg_sleep`, SKU `' or '1'='1`, a
  `lines` object, scalar lines, `1e3`/`1.0`/`-0`/20-digit counts, and a payload that is an array, `null`, a string or
  an object. All were rejected or handled. No dynamic SQL ran and every table was intact.
- `pg_sleep` text in the month cell is accepted as `2026-11`: the regex reads only the first 7 characters, and
  nothing is executed.
- **Limits hold:**
  - 2,001 lines are rejected in 2 ms, and 200,000 in 258 ms.
  - A full 876-line file is accepted in 154 ms.
  - `statement_timeout` is 30 s for n8n and 15 s for the reader.
  - The advisory lock queues ingests one at a time.
- **Path traversal: none.** Live: `month/..%2F..%2Fetc` and `month/2026-11/x` → 404. The month name must match
  `^(19|20)\d{2}-(0[1-9]|1[0-2])$` before any SQL. Error bodies are generic.
- **What the reader can reach:** it cannot read `sender` or run any `fn_*` (42501). It can read file names and errors,
  which the page shows.
- **Formula, DDE or CSV injection into the registry Excel: not possible today.** The registry has only reference data
  and integers, and no visitor text. The head-office email holds only office codes, names, statuses and counts.
  **Watch the future master's Submissions sheet** (file names and errors): write those values as string cells, which
  SheetJS and exceljs never turn into formulas. If a CSV is ever exported, prefix `'` to values starting with
  `= + - @` or a tab or CR.
- **HTML or script in cells:** escaped in both replies and in the head-office email (reasoned from the code).
- **Masked sender:** `fn_month_submissions` masks to `x***@domain`. No sender reaches the site, the replies' registry or
  the head-office email.

## Cost

- **Gmail:** the binding limit is how much the account may **send** (~500 a day on a free account), which finding 2
  can exhaust. API quota is not a concern: an email costs about 115 units (2 gets, a reply and mark-as-read), so 15
  emails a minute is about 29 units a second against 250 per user per second.
- **n8n:** up to 21,600 router runs plus sub-flow runs a day, and the memory bombs (finding 1).
- **Supabase egress:**
  - Each accepted reply reads the month registry, ~200 KB as JSON. At ≤ 200 a day that is ≤ 1.2 GB a month against
    the free plan's 5 GB.
  - The site's month document is 62 KB raw (8 KB gzipped). Behind the CDN it costs little, and nothing that finding 6's
    fix doesn't remove.

## n8n flow checkup (brittle points)

1. **The real database call has never run through n8n.** In every recorded run (#37–42, manual) "Load and reconcile"
   and the Gmail nodes were pinned. Two things are unconfirmed on a real email:
   - that the Postgres node (v2.8) passes the JSON `payload`, which is full of commas, as **one** `$1` (n8n splits
     `queryReplacement` on commas unless it detects JSON);
   - that `headers['authentication-results']` has the shape the code expects.

   Send one real test file before calling it live. Run #37 also shows Extract From File failing on the pinned file
   ("Bad compressed size: 0 != 362").
2. **No error handling on the database or Gmail nodes.** If the database is down, hits its connection limit (5) or
   times out:
   - the sub-flow fails with no reply, and the email stays unread;
   - the router's Execute Workflow node fails, and the **rest of that poll's batch (up to 15 emails) is never routed**.

   Fix: set "On Error: continue (error output)" on the router's three Execute Workflow nodes and on "Load and
   reconcile", with a short "temporarily unavailable" reply. Add an Error Workflow.
3. **Extract From File `onError: continueRegularOutput`** turns any parse error into "The file has no sheet named
   Revision". It is safe but misleading.
4. **"Write the reply"** shows an empty "Revision not accepted" table if `result` is missing.
5. **Mail is never re-polled.** The Gmail trigger takes at most 15 unread emails a minute and moves its time window.
   Check whether a burst above 15, or a run that crashed (finding 1), leaves emails unread and never processed.
6. **The router counts attachments only 3 levels deep** (its `fields` mask), but the sub-flow downloads all of them.
   This is low risk once the other limits are in place.
7. **The router's static data** (`state.seen`) grows with every distinct sender. It is pruned after 24 hours but
   rewritten every minute.
8. **The demo month never moves, so time breaks two things:**
   - The day-6 head-office run on 6 Jan 2027 and later reads a month with no CRM rows and mails an empty registry to
     the demo inbox.
   - `fn_reset_tryit` deletes "files received after the open month ended". If the owner ever loads December CRM, try-it
     files received in December with `month` null are **never purged**.

   Fix: purge on `received_at >= '2026-12-01'` (the go-live date as a literal), or on a submission-id watermark above
   the loaded history.
9. **The 5 MB check uses `sizeEstimate`** (the whole email, base64), not the attachment (finding 1).
10. **The unverified sender error lives only in the Code node** (finding 4).

## Recommended order

1. Extract From File `Range = A1:H2010` (one option; stops the tiny-file crash). Then the zip / size check in "Pick the
   revision file", and "Under 5 MB?" lowered to ~300 KB.
2. In the router: verify the sender properly, reply only to verified senders, add a global reply budget, skip
   auto-submitted mail, and send no repeated flood-guard replies.
3. Send one real end-to-end test email. Add error outputs and a fallback reply on the router's Execute Workflow nodes
   and on "Load and reconcile".
4. SQL: `sender_verified` decides who is a stranger, the flood guard counts normalised senders with a per-domain cap,
   and stored errors are capped. Then purge on a fixed date.
5. Site: 404 any query string on `/api/office-cost/*`, and strip bidi and control characters in `shape.ts`.
6. Optional: a column grant without `comment`, execution pruning, and `zlib` with `maxOutputLength` on the n8n server.

## Not tested

- Anything that sends or receives mail: backscatter, Gmail spam placement, and Gmail's sending limit for this account.
- Whether Gmail strips a sender-supplied `Authentication-Results` header. Whether mailparser's header map keeps the
  first or the last one.
- How n8n 2.x's Postgres node splits `queryReplacement`.
- The n8n server's real memory limit, and whether Extract From File runs in the main process on this version (it does
  in stock n8n). How the Gmail trigger behaves on bursts and after a crash.
- Supabase-side timings: the PGlite figures are local. The only live timing is the 4.7 s cold month read.

## Fixed 12-03 (findings 1 and 2, live in n8n)

Owner's go ("Fix HIGHs now"). Edited through the n8n MCP, tested with pinned data, published. No email was sent and no
real mail was processed.

| Workflow | Rollback point (before) | Published (after) |
|---|---|---|
| Office cost revision `WvqlqQUoUOSgynbB` | `fe564b42-fed2-4029-a39f-a98def0dd0ed` | `b422a42c-8003-45a7-9044-b1a37c19ce89` |
| Demo inbox router `NEWtvOtSGRoE3XK2` | `eef13be8-69e0-4910-ac6f-0218598e0366` (before the office-cost route: `704b701f-…`) | `c276c256-58a4-4360-8b80-49ef63944a0b` |

- **Finding 1:** Extract From File reads only `A1:H2010`. "Pick the revision file" takes the attachment only if it is a
  zip (`PK\x03\x04`) of at most 150 KB, at most 40 entries and 2 MB declared unpacked; otherwise the email is marked
  read with no reply. "Under 5 MB?" is now "Under 300 KB?" (307,200). The file name loses control and bidi characters
  and is cut to 80 characters before it is echoed or stored. Not done: the server-level `zlib` change (step 4).
- **Finding 2, office-cost route only:** the router replies only when Gmail's topmost `Authentication-Results`
  (authserv-id `mx.google.com`) has `dmarc=pass` with `header.from` equal to the From domain, the From holds one
  address and any Reply-To is the same address. Auto-Submitted other than `no` and Precedence bulk/list/junk are only
  marked read. At most 5 office-cost emails per sender and 150 office-cost replies in all per rolling 24 hours (router
  static data); one "office cost limit" notice per sender per 24 hours. Both caps sit under the SQL guard (5 / 200), so
  the SQL flood-guard reply cannot be reached from n8n. Unverified mail never reaches the sub-flow. The invoice and
  email parser routes are unchanged (proved equal on a replay of old and new code).
- Tests: n8n executions 43–48 (office cost) and 49 (router), plus a local harness of 27 routing cases.
- Still open: findings 3–9, `sender_verified` in SQL (finding 4 step 3), the same rules for the other demos, and one
  real end-to-end test email.
