# Supplier Inbox Copilot: plan to finish the demo (2026-12-03, late)

Owner's ask (12-03): "Finalize the demo fully: I want to click through and test as end user/client & I want to have
understanding + experience + tool to scan & understand telemetry."

A plan only. Nothing here was built or run. Every paid run below gets its own plan, digest and cost first and waits for
your "go". Figures come from today's ledger and `.log/report/2026-12-03-foundry-telemetry.html`. No account names, ids or
endpoints in this file.

**Where we are:** M1 done. M2 open on two items: the guardrail and the USD 15 budget alert on the current subscription.
M3 ran today and all six gates pass. Triage prompt v2 is cached for 9 of 30 emails; the other 21 wait (~USD 0.03).
Spend today ~USD 0.48 of the USD 0.50 session cap; the project cap is USD 15. M4–M8 not started. The page's popup is
built and hidden, and it still shows the answer key, not a recorded run.

## 1. What "done" means

### 1a. Client click-through (what a prospect gets on vosk.dev)

On `/work/supplier-inbox` the prospect opens "Agent run" and gets this, all replayed from real recorded runs:

| Step | What they see | Built from | Status |
|---|---|---|---|
| 1. Inbox | All 30 emails as a mailbox list, with type, urgency and risk chips; the 8 samples pinned as a guided tour | cache/triage (v2 on all 30) | data ready after the 21-email run |
| 2. Triage | Chips fill in, with real timing ("gpt-5.4-mini, 1.3 s") | cache + ledger | data ready |
| 3. Document | The PDF page next to the fields read from it. Hovering a field outlines where it sits on the page; its confidence shows as a hint | cache/documents (regions are recorded in page inches) + page images rendered once with pymupdf | data ready; UI to build |
| 4. Reconcile | The case with flags against earlier quotes and POs ("INV-2041 bills 4.80, Q-118 agreed 4.35: overcharge 540.00 EUR"), each citing its pages | M4 reconcile (code) + summary (model) | M4 |
| 5. Drafted reply | The agent's draft to the supplier or to AP, with citations. **Approve** / **Reject** buttons. Nothing is sent; the page says what a real build would do next (e.g. put the invoice on hold in the ERP) | new small stage (decision 2) | M4 |
| 6. Ask the inbox | The 6 suggested questions, recorded answers with citations that open the PDF at the cited page; "show steps" reveals the tool calls and file-search hits | M5 agent runs | M5 |
| 7. Run details | Per email: models, seconds, tokens, cost of each call | ledger | data ready |
| 8. How it works / Scoreboard | Diagram, stage panels, real gate scores and the two-model comparison with the run date | M6 | M6 |

Plus your video walkthrough and a "Request demo" button beside "Agent run" (you give the link and choose the target).

**Live mode, options** (the 12-01 rule: the public page stays replay-only, no Azure credential in Vercel):

| Option | What it is | Cost to build / run | CLAUDE.md rule it touches |
|---|---|---|---|
| L0: none | You test through `fops` commands and the viewer only | 0 | none |
| **L1: owner-only live lab (recommended)** | `fops lab`: a local page on your machine (127.0.0.1, Python standard library, no new site code). Drop in a new `.eml` or PDF, see the plan and cost, click "Run", watch triage → read → reconcile → draft → ask, results in a git-ignored `cache/lab/`. The same digest and spend cap as every paid call | ~2 agent-days; per test email ~USD 0.002 (no PDF) to ~0.04 (an invoice page on gpt-4.1); one question ~USD 0.02 | none: `foundry/` exception (Python + Azure); the credential stays in your Azure CLI profile |
| L2: secret-gated live on Vercel | Live run / ask behind a secret, on the deployed site | ~4 agent-days; needs a service principal in Vercel (a model and CU role for runs, more than Agent Consumer) | § Stack amendment (new Azure credential), review C5 / C6, caps, a /privacy line. Breaks the 12-01 rule |

### 1b. Understanding: how it works (for the page and for you)

| Stage | Model or service | Why this one | What its gate proves |
|---|---|---|---|
| Triage | gpt-5.4-mini, structured output (nano once quota comes) | Small and fast: ~USD 0.0013 and 1–4.5 s per email | ≥ 28/30 types right; em-019 gets all three risk flags; noise makes no case |
| Supplier / lookalike domain | Plain code (edit distance ≤ 2) | Fraud checks must not depend on a model | Exact by test |
| Read documents | Content Understanding: `prebuilt-invoice` on gpt-4.1; custom zero-shot `kestrel_quote` / `kestrel_contract` on gpt-5.4-mini; `prebuilt-layout` with no model for price lists and letters | prebuilt-invoice takes full-size models only; layout is the cheapest (USD 0.005 a page) and its tables are parsed in code | Header fields ≥ 0.95 (digital), line items F1 ≥ 0.90, D13 every row, scans scored separately |
| Reconcile | Code for all arithmetic; gpt-5.4-mini writes one summary line from facts only | Numbers never come from a model | All 6 planted findings, exact values, no extra flag |
| Draft reply | gpt-5.4-mini from the case facts, with citations | Shows the human-in-the-loop step | Every figure in the draft equals the case record (checked in code) |
| Answer | Foundry prompt agent on gpt-5.4-mini: file search over 47 files + `find_cases` / `get_case`; guardrail with indirect-attack detection | No search service and no container, so nothing bills while idle | 6 questions right with right citations; refuses off-topic; takes no action on em-019 |
| Evaluate | Golden files, Foundry evaluators, gpt-4.1 as the comparison | Measured, not claimed | Scoreboard gates, agreed with you after run 1 |

Deliverables: the page's "How it works" tab (diagram + these panels, with real scores) and a one-page owner doc
`foundry/supplier-inbox/docs/how-it-works.md` (the same table plus cost per stage and where to look when it breaks).

### 1c. Telemetry tool

| Piece | What you get | Who / effort | Cost |
|---|---|---|---|
| **T1 `fops runs` + `fops viewer`** (fold `tools/run_viewer.py` into fops) | `fops runs`: one line per run (wall time, calls ok/error, tokens in/cached/out, cost counted vs repriced, slowest call, throttles). `fops run <id>`: call by call. `fops viewer`: today's HTML, plus a run picker, per-stage p50/p95 latency and plan vs actual | agent, 1 day | 0 |
| T1b pricing fixes in `fops/prices.py` / `plan.py` | Cached tokens no longer counted twice; deployment-type rates (gpt-4.1 Standard ~1.21× list, mini Data Zone ~1.1×, inferred from Azure's own cost metric); per-analyzer token profiles taken from the ledger; worst case = observed max × 1.5 | agent, 0.5 day | 0 |
| T2 `fops metrics` | Reads Azure Monitor platform metrics (always on, free) for a run's window: requests by status (the 12 hidden 429s), tokens per deployment, pages, estimated cost; matches them against the ledger, as the telemetry report did by hand | agent, 0.5 day; the resource path goes in `.env.local` under a name | 0 |
| T3 diagnostic settings + `fops logs` | You turn on RequestResponse + AzureOpenAIRequestUsage to the existing Log Analytics workspace (2 min, after the 0.1 GB daily caps). The agent adds saved KQL queries and `fops logs <run>`. Shows each call CU makes internally (metadata, no prompt text) | you 5 min; agent 0.5 day | < 1 MB per run, so ~USD 0; the cap bounds a mistake at ~USD 0.30/day |
| T4 `fops --trace` (OpenTelemetry → App Insights) | Spans for run / stage / item / call with run id, model, tokens and cost as attributes; message content off. You see them in Application Insights' end-to-end view. Adds 3 Python packages to `foundry/`'s own lock | agent, 1–1.5 days | ~USD 0 |
| T5 agent traces in Foundry | The Foundry portal's Tracing view works for the M5 agent once App Insights is connected (it already is): each answer's tool calls and file-search steps | comes with M5 | ~USD 0 |

**Recommended:** T1 + T1b + T2 now (free, no owner step); T3 once you set the caps; T4 + T5 with M5, where tracing shows
the most (an agent's tool loop). The ledger stays the record for cost and the spend cap; Azure is the view from the
service side.

## 2. Milestones M4–M8, re-cut for this goal

Costs use today's real figures: triage ~USD 0.0013 per email; an invoice page on gpt-4.1 ~USD 0.021–0.033 (8.8–10.9K
tokens in, ~1K out, 41–77 s at 10K TPM); a quote ~USD 0.01; a layout page USD 0.005. Agent answer on gpt-5.4-mini
~8K in / 0.4K out ≈ USD 0.01 per model call, 2–3 calls per answer with tools. File-search fees are **unverified**.

| Chunk | What's built | Files / areas | Paid runs (est / max USD) | Your steps | Agent-days | Gates |
|---|---|---|---|---|---|---|
| **M3-close** | Triage v2 on the other 21; D10 / D17 fixes (§ 5); the needs-review rule; re-score | `pipeline/adapter.py`, `read_documents.py`, `checks.py`, `fops.toml`, `NOTES.md` | triage 21: 0.03 / 0.15 (digest `b08985e5af` now, will change after the fixes); D17 on layout: 0.005 | "go" | 0.5 | All six M3 gates on 30/30 current items; both "not judged" triage gates judged |
| **T (telemetry)** | T1, T1b, T2, then T3, T4 | `fops/` (new `runs.py`, `viewer.py`, `metrics.py`, `logs.py`), `fops/tests/`, `tools/run_viewer.py` (moved) | 0 | caps + diagnostic setting (T3) | 3–3.5 | Offline tests; `fops metrics` matches the ledger to the token for today's runs |
| **M4 reconcile + store + draft** | `reconcile.py` (all 7 rules, pure functions, a pass and a fail test each), case builder, summaries, draft replies, `db/schema.sql`, `store.py` into `supplier_inbox_demo` (loader role; chef) | `pipeline/reconcile.py`, `pipeline/draft.py`, `pipeline/prompts/`, `db/`, `pipeline/tests/` | summaries ~20 cases: 0.04 / 0.10; drafts: 0.06 / 0.15 | paste the DDL, set the loader password, run the load | 2.5 | 6/6 findings exact, no extra mismatch / duplicate; store twice = same counts; `get_advisors` zero lints; draft figures = case figures |
| **M5 vector store + agent** | `load_vectors.py` (47 files), `agent/definition.json`, `create_agent.py`, `fops ask` (the function-tool loop), recorded answers for the page | `pipeline/load_vectors.py`, `agent/`, `fops/` (ask command only) | ~0.5–1.0 incl. 2–3 rounds of fixes | create the guardrail; "go" | 2 | 47 files completed; "INV-2041" finds D05.md; 6 questions right with citations; off-topic refused; em-019 not acted on |
| **M6 evals + CI + scoreboard** | Custom checks in pytest, built-in evaluators in Foundry, gpt-5.4-mini vs gpt-4.1, `scoreboard.json`, `.github/workflows/supplier-inbox.yml` (no paid calls on PRs) | `evals/`, the workflow file | one full run ~2.5–3.5 (40 answers + ~200 judge calls + 10 adversarial × 2 models); budget two runs: ~6 | OIDC federated credentials + 3 repo variables; "go" | 3 | As SPEC; final gates agreed after run 1; a deliberately broken rule fails CI |
| **M7 site click-through** | Replay schema v2 (30-email inbox, timings / tokens / cost per call, regions, drafts, tool steps); exporter from the cache; page images + highlight overlay; tabs Inbox, Ask, How it works, Scoreboard; video slot, Request demo | `foundry/supplier-inbox/tools/export_replay.py`, `data/supplier-inbox/replay.json`, `public/samples/supplier-inbox/`, `src/lib/supplier-inbox/`, `src/components/supplier-inbox/`, the `agent` entry in `src/lib/work.ts` | 0 | copy review; `SUPPLIER_INBOX_ENABLED` on Preview, then Production; video link; button target; price row | 5 | typecheck, lint, build, vitest; keyboard only; 360 px; showcase page fits 1440×900, 1366×768, 1280×800 |
| **Lab (L1)** | `fops lab` local page over the same stages, `cache/lab/` git-ignored | `fops/lab.py`, `fops/lab/` | per use, as in § 1a | your own tests | 2 | A new email runs end to end; the spend cap holds; nothing written to `cache/` |
| **M8 launch checks** | Budget alert exists, low quotas, forbidden-resource check (read-only), README / NOTES complete, final report. Public MCP server stays phase 2 | `README.md`, `NOTES.md` | 0 | budget alert | 0.5–1 | SPEC M8 minus MCP |

**Total ~18.5–19.5 agent-days.** Paid total ~USD 7–8 at the estimates, ~USD 9–10 with the live-lab tests. That fits
m2-setup's USD 5–10 and the USD 15 cap (USD ~0.48 spent).

**Parallel lanes (disjoint files):** M3-close (`pipeline/` fixes), T (`fops/` + `tools/`) and M7 data (exporter + `src/lib/`)
can run at once. M4 code (`reconcile.py`, `draft.py`) can start beside them; it touches no file the M3-close agent owns.
M7 UI follows the schema. M5 needs the M4 cases; M6 needs M5; the Lab needs M4. `NOTES.md` belongs to one agent at a time.
The other agents send their lines to the main chat. One `pnpm build` at a time (M7 owns it).

## 3. Recommended order

**Launch now (all free, no owner step):**
1. **T1 + T1b + T2, telemetry:** `fops runs` / `run` / `viewer` / `metrics` and the pricing fixes. Files: `fops/`,
   `fops/tests/`, `tools/run_viewer.py`. Ends the hand-built telemetry report and corrects the plan's estimates before
   the next paid run.
2. **M3-close code + M4 reconcile code:** D10 normalisation, the D17 route override, the needs-review rule, and
   `reconcile.py` with its tests. All re-scored from the cached raw results, no call. Files: `pipeline/` (not `fops/`),
   `fops.toml`, `NOTES.md`. Hands you one digest covering triage 21 + D17.
3. **M7 data layer:** replay schema v2 + `export_replay.py` writing `source: "recorded"` from today's cache (triage +
   documents + timings + regions + page images); later stages stay on the answer key, marked as such until M4–M6
   land. Files: `src/lib/supplier-inbox/`, `data/supplier-inbox/`, `public/samples/supplier-inbox/`, the exporter. One
   `pnpm build`.

**Then, each after a printed plan + digest + your "go":** triage 21 + D17 (≤ USD 0.16) → M4 summaries + drafts (≤ USD 0.25)
→ the page UI and the Lab (free) → guardrail, then M5 (~USD 1) → OIDC, then M6 (~USD 6) → copy review, Preview, video,
Production → M8.

## 4. Decisions for you

| # | Decision | Recommended |
|---|---|---|
| 1 | **Live mode.** Keep the 12-01 rule: the public page is replay-only and reads a replay JSON shipped in the build (actions-page fork 7A, records still loaded to Supabase). Live testing only in an owner-only local lab (L1). Not live on Vercel (L2) | **Yes to both: 7A + L1** |
| 2 | **Drafted reply + Approve / Reject**, a new stage beyond SPEC (which builds no replies). Drafts are never sent; Approve / Reject on the page changes only what the visitor sees | **Yes**, for every case (~USD 0.06) |
| 3 | **Spend.** Replace the USD 0.50 session cap with budgets per chunk: M3-close + M4 USD 0.50, M5 USD 1.50, M6 USD 6, Lab USD 2 (total ~USD 10 of the USD 15 cap). The fops per-run cap stays USD 1 (`--cap 4` for the eval run). Set the budget alert on the current subscription first | **Yes** |
| 4 | **Models.** Stay on gpt-4.1 (invoices + comparison) and gpt-5.4-mini (everything else), or wait for gpt-5.4 / nano quota | **Stay**; swap before gpt-4.1 retires on 2027-04-14 (invoices re-read for cents) |
| 5 | **gpt-4.1 TPM 10K → 50K** if the quota allows (idle TPM costs nothing). Invoice reads drop from 41–77 s to a few seconds, a lab test stops waiting, the M6 comparison from ~1 h to ~10 min | **Yes** (Azure portal → the deployment → Edit → capacity) |
| 6 | **Telemetry on:** 0.1 GB daily caps, then the diagnostic setting (T3), and OpenTelemetry tracing from fops and the agent to App Insights (T4/T5), message content off | **Yes**, ~USD 0 a month |

Still open from M2 (no decision, just steps): create the guardrail (before M5), set the budget alert (before the next
paid run).

## 5. Data issues from today, fixed along the way

| Issue | Fix | Where / cost |
|---|---|---|
| **D10 `po_number`**: prebuilt-invoice returned `7695`; the PDF says `PO-7695` | Adapter: a digits-only PO is replaced by the `PO-<digits>` token found in the document's markdown, otherwise kept and flagged. The record must hold `PO-7695` or reconciliation won't match the order | M3-close; re-adapted from the cached raw result, 0 |
| **D17 routed to prebuilt-invoice** (em-028 is a credit-note email, D17 is a dispute letter); prebuilt-invoice invented invoice fields for it | A per-document route override in `fops.toml` (D17 → `prebuilt-layout`, as golden has it), recorded in NOTES; re-read on layout. Reconcile must never treat a letter as an invoice (false duplicate / mismatch). Later, worth a look: routing by document content (CU classification), a Learn check first | M3-close; USD 0.005 |
| D17 `93,00` vs `93.00` (OCR at a noisy dot) | Number match in `must_contain` accepts a decimal comma | checks, 0 |
| **Low confidences on prebuilt-invoice** (0.23–0.8) on values that are right | Don't use SPEC's 0.80 confidence rule: every invoice would need review. Needs review = any flag, any risk flag, or a failed check in code (line sum = subtotal, subtotal + tax = total, PO / quote known, sender domain matches). Confidence stays visible as a hint. NOTES deviation | M3-close / M4, 0 |
| **Cost estimate ~2× low for invoices**: plan 5,200 in / 180 out per page; actual 8.8–10.9K in + ~1K out + ~600 embedding tokens, at Standard / Data Zone rates | Token profiles per analyzer from the ledger; rates per deployment type, marked "inferred from Azure's cost metric" until the price page shows them | T1b, 0 |
| **The worst-case cap guard undercounts**: D06 cost USD 0.0334 against a worst case of 0.0297, and the 10 unpriced invoice lines were counted at that worst case | Worst case = observed max per analyzer × 1.5; an unpriced line counts at the cap's remaining room, not the estimate; cached tokens no longer counted twice | T1b, 0 |
| 12 × 429 throttles inside CU, which the ledger can't see | Shown by `fops metrics` (T2) and the diagnostic logs (T3); removed by decision 5 | 0 |
| **Two triage gates "not judged"** while v2 covers 9 of 30 | The v2 run on the other 21 emails | M3-close, ~USD 0.03 (max 0.15) |
| triage-v2's two examples mirror the two misses (em-021, em-026): 30 emails leave no held-out set | Say so on the scoreboard next to the triage score | M6 copy, 0 |
