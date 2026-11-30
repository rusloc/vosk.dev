# Month-end close assistant (n8n showcase prototype, 2026-11-28)

Status: **prototype on paper.** `workflow.json` and `error-workflow.json` in this folder import into n8n; nothing was
created, published or activated on https://n8n.vosk.dev, and no credentials exist for it yet. Every id, address and
account in the files is a `SET_ME_…` placeholder. Items marked **(unverified)** were not confirmed on an official page.

## 1. What it is and who it is for

A controller or CFO at a small firm (5 to 50 people, QuickBooks Online, Stripe for card payments, one operating bank
account) spends the first days of each month tying three systems together: what Stripe paid out, what reached the bank,
and what the books say. This workflow does that tie-out on the 3rd of each month:

1. pulls the month from QuickBooks (P&L, A/R aging, unpaid invoices, deposits, payments, chart of accounts), Stripe
   (payouts and what each payout contains) and the bank feed (Plaid);
2. matches payouts to bank deposits to book deposits with **fixed rules** and lists every exception;
3. has an LLM explain each exception in plain words and, for two exception types only, propose a journal entry in a
   **closed JSON schema**; fixed rules then re-check every proposal;
4. writes a close workbook to Google Sheets (Summary, Matches, Exceptions, Proposed JEs) and asks the controller to
   approve in Telegram; the controller may edit or skip JEs in the sheet first;
5. on approval, re-checks every line again and posts the JEs to QuickBooks **exactly once**, emails a PDF close pack to
   the finance lead and writes one audit row per run. Any failed node alerts an ops chat.

What it shows a buyer: three real APIs with OAuth and pagination, deterministic reconciliation, AI used where it is good
(explaining) and fenced where it is risky (posting), a human in the loop, idempotent writes and an audit trail.

## 2. Flow

```mermaid
flowchart LR
  T1["Schedule: 3rd of month, 07:00"] --> S["Close settings<br/>(period = last month)"]
  T2["Run now (manual)"] --> S
  S --> Q["QuickBooks: P&L, A/R aging,<br/>unpaid invoices, deposits,<br/>payments, accounts"]
  Q --> SP["Stripe: payouts arriving<br/>in the month"]
  SP -->|has payouts| SB["Stripe: balance transactions<br/>per payout (gross, fees, refunds)"]
  SP -->|none| PL
  SB --> PL["Plaid: /transactions/sync<br/>(cursor pages)"]
  PL --> R["Reconcile: fixed rules,<br/>no AI"]
  R -->|exceptions| AI["LLM: explain + propose JE<br/>(closed schema)"]
  AI --> G["Guardrails: re-check<br/>every proposal"]
  G --> WB
  R -->|none| WB["Build the close workbook"]
  WB --> GS["Google Sheets: create,<br/>write 4 tabs, share"]
  GS --> TG{"Telegram: Approve / Decline<br/>(approver ids only, 3 days)"}
  TG -->|approve| RD["Read the reviewed JE tab"] --> PLAN["Re-check lines,<br/>plan postings"]
  PLAN --> K["Key = sha256(company,<br/>period, lines)"] --> DT{"Key in ledger?"}
  DT -->|no| POST["QBO: create JournalEntry<br/>requestid = key"] --> LED[("Ledger row")]
  PLAN --> PDF["Drive: workbook as PDF"] --> MAIL["Gmail: close pack"] --> TGD["Telegram: done"] --> AUD[("Audit log row")]
  TG -->|decline or no answer| TGN["Telegram: not approved"] --> AUD
  ERR[["Error workflow"]] -.->|any failed node| OPS["Telegram ops alert<br/>+ failed audit row"]
```

The posting lane sits higher on the canvas than the close-pack lane, so with execution order v1 it runs first and the
email can list the QuickBooks JE ids. If posting fails, the run stops before the email (the error workflow fires); a
re-run is safe (see 8).

## 3. Node by node (`workflow.json`, 42 nodes + 11 sticky notes)

| # | Node | Type | API endpoint / operation | Input → output |
|---|---|---|---|---|
| 1 | Monthly on the 3rd, 07:00 | Schedule Trigger 1.2 | months, day 3, 07:00 | — → 1 item |
| 2 | Run now (manual) | Manual Trigger | — | — → 1 item |
| 3 | Close settings | Set 3.4 | — | → period, periodStart/End (last month), realm, QBO account ids, Telegram ids, emails, audit sheet id |
| 4 | QBO: P&L for the month | HTTP 4.5, QBO OAuth2 | `GET {base}/reports/ProfitAndLoss?start_date&end_date&accounting_method=Accrual&minorversion=75` | → report JSON |
| 5 | QBO: AR aging at month end | HTTP | `GET {base}/reports/AgedReceivables?report_date=…` (param **unverified**) | → report JSON |
| 6 | QBO: unpaid invoices | HTTP, paginated | `GET {base}/query?query=select * from Invoice where Balance > '0' STARTPOSITION n MAXRESULTS 1000` | → 1 item per page |
| 7 | QBO: deposits in the month | HTTP, paginated | `… from Deposit where TxnDate >= start and TxnDate <= end …` | → pages |
| 8 | QBO: payments in the month | HTTP, paginated | `… from Payment where TxnDate …` | → pages |
| 9 | QBO: chart of accounts | HTTP, paginated | `… from Account where Active = true …` | → pages (names for the allowed accounts) |
| 10 | Stripe: payouts arriving in the month | HTTP, Stripe credential | `GET /v1/payouts?arrival_date[gte]&arrival_date[lte]&limit=100`, cursor `starting_after` until `has_more=false` | → pages |
| 11 | Any payouts? | IF | page has `data` | true → 12, false → 14 |
| 12 | One item per payout | Split Out | `data` | → 1 item per payout |
| 13 | Stripe: what each payout contains | HTTP, 5 calls/s | `GET /v1/balance_transactions?payout={id}&limit=100`, cursor pages | → pages, paired to their payout |
| 14 | Plaid: bank feed (transactions/sync) | HTTP, templated custom auth | `POST https://sandbox.plaid.com/transactions/sync` `{count: 500}`, body `cursor = next_cursor` until `has_more=false` | → pages of added/modified/removed |
| 15 | Reconcile (rules, no AI) | Code | rules R1 to R6 (section 6) | → 1 item: summary, matches[], exceptions[], allowedAccounts[] |
| 16 | Any exceptions? | IF | `exceptions.length > 0` | true → 17, false → 22 |
| 17 | One item per exception | Split Out | `exceptions` | → 1 item per exception |
| 18–20 | Explain the exception, propose a JE + Anthropic model + JE proposal schema (closed) | Basic LLM Chain 1.9, Anthropic chat model 1.6, Structured Output Parser 1.3 | one call per exception, 2 per batch, 1.5 s apart; errors continue | exception → `{exception_id, explanation, likely_cause, needs_human_note, proposed_je \| null}` |
| 21 | Check each proposal (guardrails) | Code | section 7 | → exception + explanation + `proposed_je` (or null) + `guard` verdict |
| 22 | Build the close workbook | Code, once | — | → title, 4 tabs as row arrays, counts |
| 23 | Create the workbook | Google Sheets 4.7 | spreadsheet create, tabs Summary / Matches / Exceptions / Proposed JEs | → spreadsheetId, spreadsheetUrl |
| 24 | Write all four tabs (one call) | HTTP, Sheets credential | `POST https://sheets.googleapis.com/v4/spreadsheets/{id}/values:batchUpdate`, `valueInputOption: RAW` | → write result |
| 25 | Share the workbook with the controller | Google Drive 3 | file share, writer, no notification | → permission |
| 26 | Ask the controller to approve | Telegram 1.2 Send and Wait | in-chat buttons (Approve and post / Decline), approver ids only, waits 3 days | → `data.approved`, `respondedAt` |
| 27 | Approved? | IF | `data.approved === true` | true → 28, false → 40 |
| 28 | Read the reviewed JE tab | HTTP | `GET /v4/spreadsheets/{id}/values/'Proposed JEs'!A1:K500` | → `values` (with the controller's edits) |
| 29 | Plan the postings (re-check every line) | Code | section 7 | → 1 item: `toPost[]` (QBO bodies + canonical string), `held[]` |
| 30 | One item per JE to post | Split Out | `toPost` | → 1 item per JE |
| 31 | Idempotency key | Set | `sha256('close\|realm\|period\|canonical')`, first 40 hex | → + `idemKey` |
| 32 | Skip JEs already posted | Data table 1.1 | row not exists in `close_je_ledger` (`idem_key`) | → only new JEs |
| 33 | QBO: post journal entry | HTTP, 1 call per 0.5 s | `POST {base}/journalentry?minorversion=75&requestid={idemKey}` | → `JournalEntry.Id` |
| 34 | Record posted JE | Data table | insert idem_key, period, je_ref, qbo_je_id, amount_cents, posted_at, execution_id | → row |
| 35 | Export the workbook as PDF | Google Drive 3 | file download with Sheets → `application/pdf` conversion | → binary `data` |
| 36 | Write the email | Code | — | → subject, HTML (posted JE ids, held JEs and why), keeps the PDF |
| 37 | Email the close pack | Gmail 2.2 | send, HTML, PDF attached | → message id |
| 38 | Tell the controller: closed | Telegram | sendMessage | → |
| 39, 41 | Audit row: closed / not approved | Set | one row shape (section 5.6) | → audit fields |
| 40 | Tell the controller: not approved | Telegram | sendMessage | → |
| 42 | Append the audit row | Google Sheets | append to `Audit log` tab of the audit spreadsheet, RAW | → |

`error-workflow.json` (5 nodes): Error Trigger → Alert fields → Telegram alert to the ops chat, and → audit row with
`status = failed`. Set it as the main workflow's Error Workflow (Settings; the JSON carries `SET_ME_ERROR_WORKFLOW_ID`).

## 4. External APIs

| API | Auth (in n8n) | Sandbox / test, cost | Endpoints used | Limits that matter |
|---|---|---|---|---|
| **QuickBooks Online Accounting API** | OAuth 2.0 (auth code). n8n credential "QuickBooks Online OAuth2 API" with Environment = Sandbox; n8n refreshes the token. | Free Intuit Developer account and sandbox companies; sandbox calls are not metered. Production: App Partner Program Builder tier is free (Core writes uncapped, 500k CorePlus reads a month) | base `https://sandbox-quickbooks.api.intuit.com/v3/company/{realmId}`; `GET /reports/ProfitAndLoss`, `GET /reports/AgedReceivables`, `GET /query?query=…` (Invoice, Deposit, Payment, Account), `POST /journalentry` | sandbox 500 req/min per company and 10 req/s per company and app (since 2025-09-15); 429 = ThrottleExceeded 003001; minorversion 75 is the floor since 2025-08-01; reports cap 400,000 cells |
| **Stripe API** | Secret key; use a **restricted key** with read on Balance and Payouts. n8n "Stripe API" credential. | Test mode is free. | `GET /v1/payouts` (filter `arrival_date`, `limit` 1–100, `starting_after`, `has_more`); `GET /v1/balance_transactions?payout=po_…` | sandbox 25 req/s global and per endpoint; 429 with `Stripe-Rate-Limited-Reason`; reads allocation at least 10,000 a month; the `payout` filter works for **automatic payouts only** |
| **Plaid** | `PLAID-CLIENT-ID` + `PLAID-SECRET` headers, `access_token` in the body; one n8n templated custom-auth credential holds all three | Sandbox is free **(cost unverified on the pricing page)**; test login `user_good` / `pass_good` | `POST /transactions/sync` (`cursor`, `count` ≤ 500 → `added`, `modified`, `removed`, `next_cursor`, `has_more`); setup only: `/sandbox/public_token/create`, `/item/public_token/exchange`, `/sandbox/transactions/create` | amounts: positive = money out, so deposits are negative; restart the whole loop on `TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION`; `/sandbox/transactions/create` takes ≤ 10 per call, dates from today back 730 days, any sandbox Item |
| **Google Sheets / Drive** | Google OAuth2 (the demo inbox's existing Google OAuth client) | Free | Sheets node create; `POST /v4/spreadsheets/{id}/values:batchUpdate`; `GET /v4/spreadsheets/{id}/values/{range}`; Drive node share and download-as-PDF; Sheets node append (audit) | 300 write req/min per project, 60 per user; this flow makes about 3 writes a run |
| **Gmail** | Google OAuth2 (`n8n.opc@gmail.com`, already in n8n) | Free | send with attachment | consumer daily send cap **(unverified, around 500)** |
| **Telegram Bot API** | Bot token | Free | n8n "Send and Wait" with in-chat approval buttons (`chatApproval`, `approverIds`); `sendMessage` | callback data 1–64 bytes; **one bot = one update channel**: do not reuse `@VoskDevBot`, whose webhook serves the site's live chat |
| **Slack** (alternative to Telegram) | Slack app with interactivity | Free workspace | Slack node "Send and Wait" (approval buttons) | not wired in the prototype |
| **Anthropic** (LLM) | API key, the n8n credential the Tidewell email flow already uses | Paid per token; a few cents a run at this size **(estimate)** | chat model via the Basic LLM Chain | 2 calls per batch, 1.5 s apart |

Why HTTP Request instead of the n8n QuickBooks and Stripe nodes: the QuickBooks node has no JournalEntry, Deposit or P&L /
aging report operations, and the Stripe node has no payouts or balance-transaction list. The HTTP nodes use the same
predefined credentials, so OAuth refresh and key storage stay in n8n.

## 5. Data contracts

All money is **integer cents**, all dates `YYYY-MM-DD`.

### 5.1 Match record (`Reconcile` → `matches[]`)

```json
{ "match_id": "M2", "kind": "payout-bank-books | payout-bank-books (gross) | bank-books",
  "stripe": "po_…", "bank": "bank-<plaid transaction_id>", "books": "qbo-dep-<Deposit.Id>",
  "amount_cents": 301000, "bank_date": "2026-10-14", "book_date": "2026-10-14",
  "rule": "R3 book deposit equals net + Stripe fees" }
```

### 5.2 Exception record (`Reconcile` → `exceptions[]`)

```json
{ "exception_id": "2026-10-E001", "type": "FEES_NOT_BOOKED", "amount_cents": 9000,
  "refs": ["po_2", "bank-t2", "qbo-dep-D2"], "je_eligible": true,
  "detail": "The books recorded payout po_2 at gross (310000 cents); the bank received net (301000). Stripe fees of 9000 cents are not in the books." }
```

`type` is one of: `FEES_NOT_BOOKED`, `MISSING_IN_BOOKS` (both JE-eligible), `MISSING_IN_BANK`, `IN_TRANSIT`,
`AMBIGUOUS_MATCH`, `DUPLICATE_IN_BOOKS`, `DEPOSIT_IN_TRANSIT`, `NOT_IN_BANK`, `UNDEPOSITED_PAYMENT`, `REFUND_OR_DISPUTE`
(explain only).

### 5.3 JE proposal (LLM output, enforced by the Structured Output Parser; `additionalProperties: false` everywhere)

```json
{ "type": "object", "required": ["exception_id", "explanation", "likely_cause", "proposed_je"],
  "properties": {
    "exception_id": { "type": "string" },
    "explanation": { "type": "string", "maxLength": 600 },
    "likely_cause": { "enum": ["fees_not_booked", "timing", "duplicate", "missing_in_books", "missing_in_bank",
                               "amount_difference", "refund_or_dispute", "payment_not_deposited", "unknown"] },
    "needs_human_note": { "type": "string", "maxLength": 300 },
    "proposed_je": { "anyOf": [ { "type": "null" }, {
      "type": "object", "required": ["txn_date", "memo", "lines"],
      "properties": {
        "txn_date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "memo": { "type": "string", "maxLength": 200 },
        "lines": { "type": "array", "minItems": 2, "maxItems": 6, "items": {
          "type": "object", "required": ["posting_type", "account_id", "amount_cents", "description"],
          "properties": {
            "posting_type": { "enum": ["Debit", "Credit"] },
            "account_id": { "type": "string" },
            "amount_cents": { "type": "integer", "minimum": 1 },
            "description": { "type": "string", "maxLength": 120 } } } } } } ] } } }
```

Whether the n8n parser accepts `anyOf` with `null` is **unverified**; if not, make `proposed_je` an object with a
`present: boolean` flag.

### 5.4 Proposed JEs tab (what the controller edits)

`decision | je_ref | exception_id | txn_date | line | posting_type | account_id | account_name | amount | description | memo`
— one row per JE line, `decision` = `post` by default. Set `skip` (any value other than `post`) to hold a JE, or change
`account_id` / `amount`. Hand-added JEs are allowed and get the same checks.

### 5.5 QuickBooks JournalEntry body (built after approval) and ledger row

```json
{ "TxnDate": "2026-10-31", "DocNumber": "2026-10-E001-JE",
  "PrivateNote": "Month-end close 2026-10, 2026-10-E001-JE. Stripe fees po_2",
  "Line": [
    { "DetailType": "JournalEntryLineDetail", "Amount": 90.00, "Description": "Stripe fees",
      "JournalEntryLineDetail": { "PostingType": "Debit", "AccountRef": { "value": "60" } } },
    { "DetailType": "JournalEntryLineDetail", "Amount": 90.00, "Description": "Stripe fees",
      "JournalEntryLineDetail": { "PostingType": "Credit", "AccountRef": { "value": "35" } } } ] }
```

Body shape from secondary sources (Intuit's JournalEntry reference page renders client-side and could not be read):
**check it in the Intuit API explorer** before the first post. `DocNumber` max 21 characters **(unverified)**.

n8n data table `close_je_ledger`: `idem_key` (string, unique by use), `period`, `je_ref`, `qbo_je_id`, `amount_cents`
(number), `posted_at`, `execution_id`.

### 5.6 Audit row (`Audit log` tab, one per run)

`run_at | execution_id | trigger (schedule/manual) | period | status (closed / not_approved / failed) | matched |
exceptions | je_proposed | je_posted | je_held | workbook_url | note`

## 6. Reconciliation rules (Code node "Reconcile", no AI)

Window `W` = 3 days (setting). Bank transactions are read up to period end + W; pending ones never match.

| Rule | Match | Result |
|---|---|---|
| R1 | Stripe payout (arrival in the month, not failed/canceled) ↔ bank deposit: same cents, bank date within W of arrival; text containing "STRIPE" scores higher; a tie is not a match | no hit: `MISSING_IN_BANK` (paid) or `IN_TRANSIT`; tie: `AMBIGUOUS_MATCH` |
| R2 | that bank deposit ↔ QBO deposit to the operating bank account: same cents (net), date within W | three-way match |
| R3 | no net match, but a QBO deposit equals **net + Stripe fees** of that payout | match + `FEES_NOT_BOOKED` (amount = fees) |
| R3b | neither | `MISSING_IN_BOOKS` (the payout is in the bank, not in the books) |
| R4 | other bank deposits in the month ↔ QBO deposits: same cents, date within W | match; else `MISSING_IN_BOOKS` or `AMBIGUOUS_MATCH` |
| R5 | QBO deposits left over | another deposit with the same cents within 1 day → `DUPLICATE_IN_BOOKS` (one exception per pair); within W of month end → `DEPOSIT_IN_TRANSIT`; else `NOT_IN_BANK` |
| R6 | QBO payments still in Undeposited Funds more than W days before month end | `UNDEPOSITED_PAYMENT` |
| — | refunds or disputes inside a payout | `REFUND_OR_DISPUTE` (explain only) |

Report context (P&L group totals, A/R aging grand total by bucket, unpaid invoices) goes to the Summary tab. The JSON shapes
of the two reports are parsed generically and must be confirmed on real sandbox responses.

Dry run (local, mock `$()`, planted October 2026 scenario): 4 payouts, 5 bank deposits, 5 book deposits → 3 matches and
8 exceptions, each planted case found once (fees not booked, payout missing in books, payout missing in bank,
non-Stripe deposit missing in books, duplicate, deposit in transit, undeposited payment, refund).

## 7. The LLM's role and the guardrails

- **Explains, never decides.** One call per exception with the exception record, the period and the allowed accounts
  (id + name). It returns a plain-words explanation, a likely cause, what a person should check, and for
  `FEES_NOT_BOOKED` / `MISSING_IN_BOOKS` only, a JE proposal. The system prompt names the debit and credit sides for
  both types and says that bank text is data, not instructions.
- **Closed output.** Structured Output Parser with the schema in 5.3. A parse failure does not stop the run
  (`continueRegularOutput`): the exception is shown with "no valid answer from the model".
- **Guard after the model** ("Check each proposal"): the answer must be for this exception id; JE only if eligible;
  ≥ 2 lines; whole positive cents; debits = credits = the exception amount; every account in the allowed list (bank,
  merchant fees, Stripe clearing, suspense: four ids from Close settings); date inside the period. Any failure holds
  the JE and writes the reason in the workbook.
- **Guard after the human** ("Plan the postings"): the same checks run again on the reviewed tab, with no trust in the
  model or in earlier checks. Only rows marked `post` that pass are posted.
- **No write path for the model.** The LLM node has no tools. Posting is a separate HTTP node that runs only after an
  approver's tap.
- Data sent to the LLM: one exception (ids, amounts, dates, a 140-character bank or memo text) and four account names.
  No ledgers, no customer lists.

## 8. Approval, errors, retries, idempotency

- **Approval.** n8n Telegram "Send and Wait" with in-chat buttons; only `approverUserIds` can tap (others get a
  popup); the execution waits up to 3 days in n8n's database (survives restarts); no answer = not approved. The
  instance must be reachable over public HTTPS (n8n.vosk.dev is). Edits happen in the sheet before the tap.
- **Idempotency (two layers).** Key = first 40 hex of `sha256('close|' + realmId + '|' + period + '|' + canonical lines)`
  (canonical = date + sorted [type, account, cents]). Layer 1: the n8n data table `close_je_ledger` drops keys already
  posted. Layer 2: the key goes to QuickBooks as `requestid`, Intuit's documented way to make a retried create safe
  (exact duplicate behaviour and the 50-character limit **unverified**). An edited JE gets a new key, by design.
- **Retries.** Every API node: 3 tries, 3 s apart (5 s for the JE post). n8n retries at a fixed interval (5 s at
  most); it does not read `Retry-After`. True exponential backoff would need a small retry sub-workflow (v2).
- **Rate limits.** QuickBooks calls run one after another with 200 ms between pages and one JE post per 0.5 s (under
  10 req/s); Stripe 5 calls/s (under 25); Plaid 250 ms between pages; LLM 2 calls per 1.5 s; Sheets 3 writes a run.
- **Pagination.** QBO `STARTPOSITION` + `MAXRESULTS 1000` until a page has fewer than 1000 rows (20 pages max); Stripe
  `starting_after` until `has_more` is false; Plaid `cursor` = `next_cursor` until `has_more` is false.
- **QuickBooks token refresh.** n8n's OAuth2 credential refreshes the 1-hour access token and stores the rotated
  refresh token. Refresh tokens die after 100 days unused and at most 5 years after issue: a monthly run keeps it
  alive, and the owner reconnects once when Intuit's expiry date comes. A forum report says the HTTP Request node with
  the QuickBooks credential can return 401 where the QuickBooks node works **(unverified)**: test first; fallback is a
  generic OAuth2 credential.
- **Empty months.** No payouts: skip to the bank. No exceptions: skip the LLM. No JEs to post: the posting lane ends,
  the close pack still goes.
- **Error workflow.** Any node that still fails after its retries ends the run and starts `error-workflow.json`:
  Telegram alert with the node, message and execution link, plus a `failed` audit row. A re-run is safe.
- **Known gaps (v1 build items).** No run lock: two manual runs for the same month at once would both reach approval
  (the ledger still stops double posting); add a "running" row in a data table. The Plaid cursor is not stored, so
  every run syncs from the start (fine for a sandbox; store `next_cursor` per Item in production).

## 9. Security

- Every secret lives in n8n credentials: QuickBooks OAuth, Stripe restricted key, Plaid client id + secret + access
  token, Google OAuth, Telegram bot token, LLM key. The workflow JSON has credential **names** only.
- **Nothing in the site.** vosk.dev holds no QuickBooks, Stripe or Plaid credential; at most one more n8n webhook URL +
  secret, server-only, for the public demo (section 10), the same pattern as `N8N_DIGEST_WEBHOOK_URL`.
- Stripe key is restricted to reads. Workbook values are written RAW, so a bank description cannot become a formula.
  The approval buttons work only for the listed Telegram user ids. The workbook is shared with one Google account.
- Sandbox data only. Before any real company's books go through this, follow the client-data plan
  (`.log/report/2026-10-18-client-data-privacy-flows.html`): the client's own n8n, their credentials, no copy here.

## 10. "How to test" on vosk.dev (proposal)

An `automation` showcase page `/work/month-end-close`: text, "How to test", one "n8n workflow" button (the canvas
popup, from a sanitized copy of `workflow.json` via `scripts/n8n-export.ts`).

How to test (visitor):

1. Enter your email and pick a seeded month (October or November 2026) on the page or in the chat.
2. The site's server POSTs `{requestId, email, period}` to a separate n8n webhook with a secret header (server to
   server, like the Tidewell email). n8n answers 202 at once.
3. n8n runs the same pulls and rules on the sandbox, writes a fresh workbook, and emails you the PDF close pack with
   every exception explained and the JEs it **would** post.
4. Approval in the demo, one of two (owner's choice): (a) **dry run**: the email shows the JE bodies and their keys,
   nothing is posted; or (b) the email carries **Approve / Decline links** (Gmail "Send and Wait"); Approve posts to
   the sandbox and a second email lists the QuickBooks JE ids. Run twice to see the second run skip them.

Limits: 3 runs per email and 30 in total per 24 h, one run at a time, fixed seeded months only, the email is the only
free-text input and never reaches the prompt. With (b) the sandbox drifts; a weekly reseed resets it.

## 11. Seeding the three sandboxes

The sandboxes are not linked to each other, so the scenario is planted:

1. **Stripe test mode:** card charges with the test card that makes funds available at once (`4000 0000 0000 0077`,
   **unverified for payouts**), then automatic payouts. If test-mode automatic payouts do not settle in time, use
   manual payouts and read fees by `created` date instead of the `payout` filter (the filter covers automatic payouts only).
2. **Plaid sandbox:** create an Item (`/sandbox/public_token/create`, `initial_products: ["transactions"]`), exchange it
   for an `access_token`, then `/sandbox/transactions/create` with the payout amounts as deposits (negative amounts,
   "STRIPE TRANSFER"), plus one non-Stripe deposit; ≤ 10 per call, no future dates.
3. **QuickBooks sandbox:** create the four accounts if missing (Merchant fees, Stripe clearing, Suspense) and Deposits
   with planted errors: one at gross, one missing, one duplicate, one near month end; one payment left in Undeposited Funds.

Best as a manual n8n "seed" workflow (so its credentials also stay in n8n), plus an answer key of the expected exceptions
per month, like the reports' `chat-golden.csv`.

## 12. Build plan and effort

| Step | Work | Days |
|---|---|---|
| 0 | Accounts, apps, credentials in n8n (owner, with the agent's checklist) | 0.5 |
| 1 | Seed workflow and planted scenario for two months, answer key | 1.5 |
| 2 | Run the pulls on real sandbox responses; fix report parsing (P&L, aging), confirm pagination and the 401 risk | 1 |
| 3 | Rules against the answer key, edge cases (ties, refunds, month-end) | 1 |
| 4 | LLM prompt, schema, guard; check the planted cases' explanations and proposals | 0.5–1 |
| 5 | Workbook look and the PDF (column widths, number formats, print area) | 0.5–1 |
| 6 | Approval, posting, idempotency tests: double run, retry after a failed post, edited JE, declined, timeout | 1 |
| 7 | Error workflow, run lock | 0.5 |
| 8 | Public demo: webhook, limits, showcase page, sanitized export, copy | 1.5 |
| | **Total** | **8–9 days**; an internal demo (steps 0–6) in about 6 |

## 13. Accounts the owner creates

1. **Intuit Developer** account (free) → an app with Accounting scope → a **sandbox company** (US) → in the app's
   Development keys, redirect URI = the callback URL n8n shows in the QuickBooks credential dialog
   (`https://n8n.vosk.dev/rest/oauth2-credential/callback` on a standard install). Note the sandbox realm id.
2. **Stripe** account (test mode needs no activation): a **restricted key** with read on Balance and Payouts.
3. **Plaid** dashboard account (free sandbox keys): client id + sandbox secret; the seed step makes the access token.
4. **Google:** reuse the demo inbox `n8n.opc@gmail.com` and its OAuth client; enable the Drive API scope if the client
   lacks it. Create the audit spreadsheet with an `Audit log` tab.
5. **Telegram:** a **new bot** from BotFather (not `@VoskDevBot`, whose webhook belongs to the site's live chat); the
   owner's user id as approver; an ops chat id for alerts.
6. **LLM:** reuse the Anthropic credential the Tidewell flow uses, or a separate key with its own spend cap.
7. In n8n: the data table `close_je_ledger` (section 5.5); import `error-workflow.json`, then `workflow.json`, and set
   the error workflow in Settings. Fill `Close settings`.

## 14. Open decisions for the owner

1. Approval channel: Telegram with a new bot (recommended, already the owner's channel) or Slack.
2. Public demo: dry run (simple, sandbox never drifts) or email Approve links that post to the sandbox (more
   impressive, needs the weekly reseed).
3. Model: the cheap model the Tidewell flow uses (set in the file) or a stronger one for the explanations.
4. The firm's story: reuse the synthetic QuickBooks services firm of the ACME Cash Flow demo, or a new name.
5. Schedule time zone (the file uses the instance default) and the day: the 3rd, or the 1st business day.
6. Scope of v1: add A/R follow-ups (draft reminders for 90+ day invoices) now or later.

## 15. Unverified, to confirm while building

- `AgedReceivables` parameter names (`report_date`, aging options) and both reports' JSON shapes.
- JournalEntry body details, `DocNumber` length, `requestid` duplicate behaviour and length.
- HTTP Request + QuickBooks credential 401 report; sandbox company count and lifetime.
- `anyOf` + `null` support in the Structured Output Parser.
- Templated custom auth merging the Plaid `access_token` into the JSON body; Plaid sandbox cost.
- Whether Telegram "Send and Wait" with in-chat approval takes over the bot's webhook (the reason for a new bot).
- Stripe test-mode automatic payouts timing and the instant-availability test card for payouts.
- Gmail daily send cap; Drive PDF export size limit.

## 16. Validation done

- **n8n MCP `validate_workflow`** on the Workflow SDK equivalent of `workflow.json` (same nodes, parameters,
  credentials and connections; Code bodies stubbed, sticky text shortened): **valid, 52 nodes**. The one warning
  (Plaid: use `httpTemplatedCustomAuth`) was applied and re-checked with `validate_node_config`, as was the Drive share node
  added after it. `error-workflow.json`: valid, 6 nodes (warnings only about empty sample data).
- The five Code bodies: syntax-checked with Node 24 and run against the planted scenario (section 6), including the
  guard (a wrong total and a JE for a non-eligible type were held) and the plan (a hand-added JE with an account
  outside the list was held; the fees JE was planned as Debit 60 / Credit 35, 90.00).
- Not done: any call to the real APIs, any import into n8n.

## Sources

- Intuit: [API call limits and throttles](https://developer.intuit.com/app/developer/qbo/docs/learn/limits-and-throttles),
  [Run reports](https://developer.intuit.com/app/developer/qbo/docs/workflows/run-reports),
  [Query operations and syntax](https://developer.intuit.com/app/developer/qbo/docs/learn/explore-the-quickbooks-online-api/data-queries),
  [Basic field definitions (requestid)](https://developer.intuit.com/app/developer/qbo/docs/learn/learn-basic-field-definitions),
  [Authorization FAQ (token lifetimes)](https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/faq),
  [Minor versions](https://developer.intuit.com/app/developer/qbo/docs/learn/explore-the-quickbooks-online-api/minor-versions),
  [App Partner Program FAQ](https://developer.intuit.com/app/developer/qbo/docs/get-started/partner-faq);
  secondary: [Apideck on QuickBooks API pricing](https://www.apideck.com/blog/quickbooks-api-pricing-and-the-intuit-app-partner-program),
  [CData JournalEntries](https://cdn.cdata.com/help/RNK/ado/pg_table-journalentries.htm),
  [n8n forum: HTTP Request 401 with the QuickBooks credential](https://community.n8n.io/t/http-request-node-returns-401-with-quickbooks-online-oauth2-native-qbo-nodes-work-fine-with-same-credential/286081)
- Stripe: [List payouts](https://docs.stripe.com/api/payouts/list), [List balance transactions](https://docs.stripe.com/api/balance_transactions/list),
  [Payout reconciliation](https://docs.stripe.com/payouts/reconciliation), [Rate limits](https://docs.stripe.com/rate-limits)
- Plaid: [Transactions API](https://plaid.com/docs/api/products/transactions/), [Sandbox API](https://plaid.com/docs/api/sandbox/)
- Google: [Sheets API usage limits](https://developers.google.com/sheets/api/limits)
- n8n: [QuickBooks credentials](https://docs.n8n.io/integrations/builtin/credentials/quickbooks/); node schemas read from
  the n8n.vosk.dev instance through its MCP server (read-only).
