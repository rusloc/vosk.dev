# Supplier Inbox Copilot: pre-build review + milestone-1 dataset check (2026-12-01)

Input: the owner's bundle `.log/report/Supplier inbox/supplier-inbox-copilot/` (dropped 12-01 17:55), read as data.
Nothing built, no Azure call, no `pnpm`. Owner decisions of 12-01 applied: **code in `foundry/supplier-inbox/`** (CLAUDE.md
§ Stack exception) and **records in Supabase schema `supplier_inbox_demo`** (loader / reader roles, Neon line at 90 %).

## 1. What it is

- A public vosk.dev demo: a fictional distributor's supplier mailbox (Kestrel Supply Co., 30 emails, 17 PDFs, two weeks
  of Nov 2026) is run through a Microsoft Foundry pipeline, and the visitor then questions the result.
- The pipeline triages each email, reads the attachments (incl. 3 scans and a phone photo), reconciles figures against
  earlier quotes / orders and raises flags: overcharge 540.00, 9-day delay, duplicate invoice, lookalike-domain IBAN change
  with an embedded instruction, a 6 % price rise, a renewal deadline that has to be calculated.
- An agent answers with citations to the email / document ids; every stage is scored against hand-built golden files.
- Cost model: processed once, cached, replay by default; only a live run or a question bills.

**Architecture as the spec states it** (SPEC.md § Pipeline, Agent, Site):

```
emails/*.json + attachments/*.pdf  (seeded, no mailbox)
  1 triage.py          Responses API, MODEL_TRIAGE, structured output; lookalike domain in code (edit distance <= 2)
  2 read_documents.py  Content Understanding: prebuilt-invoice, prebuilt-layout, custom kestrel-quote / kestrel-contract
  3 reconcile.py       pure functions for all arithmetic; MODEL_REASON writes the summary from facts only
  4 store.py           Postgres `demo` schema (9 tables)          5 load_vectors.py  47 .md files -> file-search vector store
  agent "kestrel-inbox": Foundry prompt agent, file search + function tools find_cases / get_case (run by the site server)
  evals: golden.jsonl / qa.jsonl / adversarial.jsonl, built-in + custom evaluators, azd ai eval, CI gate, scoreboard.json
  site: /showcase (8 sections) + POST /api/demo/run|ask (SSE), GET scoreboard|case, limits + daily cap, public /api/mcp
```

Forbidden by the spec: AI Search / Foundry IQ, Cosmos / standard setup, hosted agents, PTU / managed compute, fine-tuning,
Content Understanding agentic mode, Fabric capacity, code interpreter.

## 2. Milestones (spec) with agent-day estimates

| Id | Goal | Acceptance check (spec) | Owner stop-points | Agent-days |
|---|---|---|---|---|
| 1 | Dataset | 30 emails, 17 PDFs, golden files; self-check passes; regenerating changes no file | none (layout agreed 12-01) | 0.5 |
| 2 | Foundry setup | One Responses call per chat deployment; no forbidden resource in the RG | Approve every resource; region; deployments; CU default mapping; App Insights; guardrail; 2 identities; budget alert | 0.5 (+ owner) |
| 3 | Triage + document reading + cache | >= 28/30 types; em-019 three risk flags; noise makes no case; header fields >= 0.95 digital, line-item F1 >= 0.90, D13 all rows, scans separate; 2nd run = 0 paid calls | Approve printed call / page counts before the first paid run | 3 |
| 4 | Reconcile + store | 6 planted findings exact, no extra mismatch / duplicate; store twice = same row counts; every rule has a pass + fail test | Approve DDL; set role passwords; run the load | 2 |
| 5 | Vector store + agent + CLI loop | 47 files completed; "INV-2041" finds D05.md; 6 suggested questions right with right citations; refuses off-topic; no action on em-019 | Approve paid runs | 2 |
| 6 | Evaluation + CI | `make eval` writes scoreboard.json; PR workflow makes no paid call; a broken rule fails CI | G6 OIDC; approve the paid eval run; agree final gates after run 1 | 3 |
| 7 | Site | Replay works with live off; limit / cap tests; keyboard + 360 px | Confirm page shape (§ 3); copy; Vercel env; push | 4 |
| 8 | MCP + launch checks | Client lists / calls both tools, 401 without key; budget alert; low quotas; README / NOTES | Issue demo keys; new dependency OK | 1.5 |
| | **Total** | | | **16.5** (public demo without MCP: 15) |

Estimates assume the decisions in § 7 are in, and include NOTES.md, tests and Supabase work (chef). Owner time for gates
is extra. Calendar time is set mostly by M2 owner gates and the paid-run approvals in M3, M5, M6.

## 3. Conflicts with this repo's rules (CLAUDE.md)

| # | Spec says | Repo rule | Resolution |
|---|---|---|---|
| C1 | "Unzip into an empty repository"; one repo with `site/`, `pipeline/`, `infra/`... | Single Next.js app; D1 (delay desk) recommended a separate repo | **Decided 12-01:** `foundry/supplier-inbox/`, excluded from tsconfig / ESLint / Vercel (§ 8). The spec's own fallback ("place `site/` inside the existing codebase, keep the rest separate") fits |
| C2 | Python 3.12 pipeline, Makefile, pytest | Site is TS only; owner works on Windows | Allowed in `foundry/` by the exception. Own `pyproject.toml` + pinned lock; the Makefile runs in CI; give PowerShell equivalents (or a `python -m tasks` runner) for the owner's machine |
| C3 | Records in Postgres schema `demo`, one `DATABASE_URL` for pipeline and site | Per-report schema + `<report>_loader` / `<report>_reader`, reader hardened, Session pooler 5432, prove 42501 on real rows, `get_advisors` = 0 lints | **Decided:** `supplier_inbox_demo`; `store.py` connects as `supplier_inbox_loader` (owner's machine), the site as `supplier_inbox_reader` via `SUPPLIER_INBOX_DATABASE_URL`. Never `anon` / `authenticated` USAGE |
| C4 | `demo_usage`, `demo_counter` written by the site (per-visitor + global cap) | The site's report logins are read-only; the one write login is `livechat_app` | (a) per-instance in-memory caps, as `src/lib/chat/route.ts` does today, plus low TPM quotas as the hard ceiling; or (b) a `supplier_inbox_app` write role on those 2 tables (livechat pattern, another credential). Recommend (a) |
| C5 | Site env: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `FOUNDRY_*`, `DATABASE_URL`, `MCP_DEMO_KEYS`, a bot-challenge provider | Only per-report reader URLs + agreed keys in Vercel; every new credential needs an owner-agreed § Stack amendment | Use the shared names of `docs/foundry/README.md` (`FOUNDRY_PROJECT_ENDPOINT`, `FOUNDRY_TENANT_ID`, `FOUNDRY_CLIENT_ID`, `FOUNDRY_CLIENT_SECRET`). The spec's `AZURE_*` names collide with CI's OIDC variables. Replay-first launch needs **none** of them |
| C6 | Content Understanding called at runtime ("Run live" re-reads documents) | Same | Spec gives the runtime SP **Foundry Agent Consumer only**, which can't call CU or a model deployment. Keep document reading replay-only: no CU key or role in Vercel |
| C7 | `/showcase`, a long page with 8 scrolling sections | Showcases live at `/work/<slug>`, one screen, no scroll; reports open in a popup; showcase grid rule (11-27) | `/work/supplier-inbox` with an "Agent run" button that opens the demo popup (tabs: Run, Ask, How it works, Scoreboard, Connect). New `agent` platform in `src/lib/work.ts` (= delay desk D8) |
| C8 | Routes `/api/demo/*`, `/api/mcp` | `/api/<report>/...` naming; proxy excludes `/api/*` | `/api/supplier-inbox/{run,ask,scoreboard,case}`; MCP later at `/api/mcp/supplier-inbox` |
| C9 | `cache/` committed and read by the site for replay | Report data doesn't ship in the build (exception: freight Parquet); `foundry/` won't be uploaded to Vercel | An export step loads replay events + case records into `supplier_inbox_demo` (read through the same reader). The 17 synthetic PDFs (1.06 MB) for "open at cited page" go to `public/samples/supplier-inbox/` like the n8n sample PDFs; needs the owner's OK as a build-shipped exception |
| C10 | Public MCP server (`@modelcontextprotocol/sdk`), bot challenge (Turnstile or similar) | No new dependency without agreement | Defer MCP to phase 2 (M8); no bot challenge while live is off |
| C11 | Chat notice "stored by Microsoft for 60 days" | /privacy describes what the site keeps | Add one line to /privacy when live ask ships |
| C12 | Forbidden list checked per resource group | Shared platform plans **hosted agents** (delay desk, board pack) in the same Foundry project | Give this showcase its own project (or RG), or scope the check to "this project uses none" (decision 5) |
| C13 | `.env.example` committed; secrets from env | Agent never reads `.env*` | Fine: `.env.example` holds names only; scripts read process env; the owner sets values |
| C14 | "Repository private until the owner decides" | Folder inherits the vosk.dev repo's visibility (not checked: `gh` isn't signed in) | If the repo is public, prompts, golden files and agent instructions are public too. Fine for a demo; say so |

## 4. Corrections from the 11-30 research and today's lookups

| Spec says | Current fact | Source |
|---|---|---|
| Chat models `gpt-4.1` / `gpt-4.1-mini`, "may switch to GPT-5.2" | gpt-4.1 and gpt-4.1-mini are **Deprecated, retire 2027-04-14** (4 months after launch). Use **gpt-5.4-mini / gpt-5.4** (GA, retire 2027-09). gpt-5.4-mini supports all agent tools (R: Tool support per model) | learn…/foundry/openai/concepts/model-retirement-schedule (updated 2026-11-24, read 12-01); R |
| Content Understanding models | GA API `2025-11-01` supports gpt-5.4-mini, gpt-5.4, gpt-5.2, gpt-4.1… and text-embedding-3-small / -large. **gpt-5.4-nano is not on the CU list** (fine for triage, which is not CU) | learn…/content-understanding/service-limits (updated 2026-11-11) |
| `text-embedding-3-large` "required by CU" | CU needs a completion and an embedding deployment mapped, but bills embeddings **only for labeled training examples**; zero-shot analyzers don't use it. Keep it mapped, expect ~0 tokens | learn…/content-understanding/concepts/models-deployments (updated 2026-10-19); pricing-explainer |
| `azure-ai-projects` 2.3.0 or later | **>= 2.11.0** | R: Platform |
| Runtime SP: Foundry Agent Consumer | Correct for invoking an agent endpoint (narrower than R's "Foundry User"). Keys not accepted; token scope `https://ai.azure.com` | learn…/agents/how-to/configure-agent (updated 2026-11-17) |
| Agent MCP endpoint (optional) | Still **preview**; protocols set by REST / SDK only | same page |
| Evaluators, `azd ai eval`, continuous evaluation | Agent evaluators mostly preview; `azd ai eval` beta; gate = `azd ai eval run show --fail-on pass-rate=0.8` with OIDC | R: Sweden Central checklist, Evals in CI |
| Guardrail with document attack detection on the agent | Agent guardrails are **preview** (prompt shields user + indirect). Spotlighting and groundedness don't apply to agents | R: Control |
| Portal workflows | Not used by this spec. Retired 12-01 | R: Changes the plan 1 |
| MCP schemas | Spec's 2 tools are flat (`question` string, `case_id` string): compliant. Keep `find_cases` flat too (optional = omitted, no nullable / `anyOf`) | R: MCP tool |
| Content Understanding status / region | **GA** (API `2025-11-01`; `2026-06-01-preview` adds agentic mode, which the spec forbids). **Sweden Central is listed** | learn…/content-understanding/overview (updated 2026-10-30); …/language-region-support (updated 2026-10-19) |
| CU price | Per-page extraction meters (minimal / basic / standard) + contextualization (standard **$1 per 1,000 pages**, from $1 per 1M tokens, 1,000 tokens a page) + your model tokens. The explainer's illustrative layout rate is $5 per 1,000 pages (East US). The Azure price page shows "$-" placeholders: **Sweden Central rates unverified**. Unclear whether a text-layer PDF bills Minimal or Standard | learn…/content-understanding/pricing-explainer (updated 2026-11-10); azure.microsoft.com/pricing/details/content-understanding (read 12-01) |
| — (for the shared plan) | **o3 and o4-mini retired 2026-11-19** (replacement gpt-5.6-sol / -terra). G2's `o3` deployment and the delay desk planner candidates need changing | model-retirement-schedule |

**Cost of this showcase (estimate, rates above):** one full pipeline pass is about 22 pages (D13 4 pages, D15 2) =
cents in CU, plus about 30 triage calls on gpt-5.4-mini (about $0.06). One agent answer on gpt-5.4-mini is about
$0.01 (8K in / 0.4K out); on gpt-5.4 about $0.03. With the spec's `DEMO_DAILY_CAP=200` the worst day is about $2 to $6.
The file-search tool-call fee is **unverified** (R covers storage only: free up to 1 GB).

## 5. Overlap with the n8n showcases

- `/work/invoice-pdf-parser`: one emailed PDF becomes one sheet row with sums checked; a scanned PDF is reported, not
  read. `/work/inbox-to-sheet-ai`: any email becomes a row with topic and deadline. Both are single-message, n8n + Claude
  Haiku, live by email.
- This one must not read as "invoice parsing again". Position it on what the n8n flows don't do: **cross-document
  reconciliation over a whole mailbox** (invoice vs quote vs order), **OCR of scans and a phone photo**, **fraud signals**
  (lookalike domain + injected instruction, no action taken), **answers with citations**, and **a published scoreboard**.
- Title / client suggestion: "Supplier mailbox audit on Microsoft Foundry", client "Purchasing and accounts payable team
  (synthetic)". About bullet 1 leads with "two weeks of supplier mail", not "invoice".
- No email-in, no upload: the visitor picks one of 8 samples and asks questions. That keeps the n8n pages the "try it with
  your own email" demos and this one the "Azure-native, measured" demo.

## 6. Shared platform reuse and order

Reuses from `docs/foundry/README.md`: G0 budget alert, G2 deployments (add `gpt-5.4-mini`, `gpt-5.4`,
`text-embedding-3-large`; already partly listed), G3 App Insights, G4 service principal (as **Agent Consumer**, live only),
G6 GitHub OIDC (CI in this repo now, paths-filtered), file search, the eval harness pattern, the site-side cap. It does
**not** need G1 (pay-as-you-go for Claude): no Claude model here. It adds the one-time CU default mapping and a guardrail.

| Order | Showcase | Agent-days | Why here |
|---|---|---|---|
| 1 | **Supplier Inbox Copilot** | 16.5 | Dataset and spec ready and verified today; prompt agent only (no hosted agent, no Claude, no n8n); its CU adapter and eval harness are reused by the board pack's M7 |
| 2 | Board-pack analyst | ~13.5 + 3 | Shorter, but blocked by the pending `cashflow_demo` load and the Claude / PAYG gate |
| 3 | Freight delay desk | 23.5 | Largest: new dataset, hosted agent, MCP host, n8n action; its planner candidates (o3, o4-mini) were retired 11-19 |

## 7. Owner decisions before code

Decided 12-01: **D-a** repo = `foundry/supplier-inbox/` in vosk.dev; **D-b** database = Supabase `supplier_inbox_demo`.

1. **Models.** Recommend: triage `gpt-5.4-nano` (fallback `gpt-5.4-mini` if < 28/30), CU completion `gpt-5.4-mini`,
   agent `gpt-5.4-mini`, scoreboard comparison `gpt-5.4`, judge `gpt-5.4-mini`, embeddings `text-embedding-3-large`.
   Not gpt-4.1 (retires 2027-04-14).
2. **Live vs replay on the site.** (a) replay only: recorded runs + recorded answers to the 6 suggested questions, no
   Azure credential in Vercel; (b) + live "Ask" (agent endpoint as an Agent Consumer SP); (c) the spec's full live run.
   **Recommend (a) at launch, (b) as a separate agreed step.** For "Edit the email" under (b), make triage a second prompt
   agent so the SP still needs only Agent Consumer. Document reading stays replay-only always.
3. **Region / project.** Sweden Central (CU listed, Agent Service GA, gpt-5.4 Global meters). **Recommend its own project**
   on the shared Foundry resource (basic setup), so the forbidden-resource check holds while the other showcases use
   hosted agents; confirm basic vs standard setup is per project before M2.
4. **Azure resources (M2).** Approve: project, 4 deployments (low TPM), CU default mapping, App Insights (G3), the
   guardrail, a build identity (Foundry User) and, only with 2(b), a runtime SP (Agent Consumer). G0 budget first.
5. **Credentials / CLAUDE.md § Stack amendment** (only with 2(b)): `FOUNDRY_PROJECT_ENDPOINT`, `FOUNDRY_TENANT_ID`,
   `FOUNDRY_CLIENT_ID`, `FOUNDRY_CLIENT_SECRET`, plus `SUPPLIER_INBOX_DATABASE_URL` (reader, already covered by the
   per-report rule). Recommend wording that names the role (Agent Consumer) and "no CU key, no model key in Vercel".
6. **Caps storage.** Recommend in-memory per instance + low TPM quotas (no write login); a write role only if the owner
   wants a true global counter.
7. **Synthetic PDFs in `public/samples/supplier-inbox/`** (1.06 MB) for the citation viewer. Recommend yes (like the
   n8n samples and the freight exception).
8. **Public MCP server + demo keys.** Recommend phase 2, after launch (new dependency + key env).
9. **Bot challenge.** Recommend none while live is off; Cloudflare Turnstile behind an interface when live ships.
10. **Page shape.** `/work/supplier-inbox`, one screen, "Agent run" popup; add the `agent` platform (= delay desk D8).
11. **Spec "Assumption" rows:** chat models -> decision 1; second model -> `gpt-5.4`; Python 3.12 -> yes; site stack ->
    the existing Next.js app under C7 / C8; records DB -> decided; MCP access -> decision 8; repository -> decided, visible
    as the vosk.dev repo is; region -> decision 3.

**Database footprint** (from the shipped data): 6 suppliers, 30 emails, 17 documents (fields JSON ~1.5 KB each),
31 line items (+54 price-list rows if stored), ~20 cases, ~8 flags, ~50 links: about **220 rows, < 0.5 MB with indexes**.
Replay events for 8 samples + 6 recorded answers: < 0.3 MB. Usage rows, only under 6(b): ~100 B per visitor-day, < 4 MB a
year if pruned to 7 days. Total **< 1 MB at load** against 327 MB used (65 %); the 90 % Neon line (450 MB) is unaffected.

## 8. Dataset check (milestone 1) and script review

**Result: `OK 126 checks passed`, exit 0** (matches the README's 126), run on a scratchpad copy:
`venv\Scripts\python.exe -I check.py --data data`, cwd = the copy, Python 3.12 venv. PDF text-layer checks ran (PyMuPDF
present). `generate.py` was **not** run (check.py didn't need it), so "regenerating changes no file" is still open: it's
the first step of the build (§ 9).

**Script review** (all 9 Python files read before running):
- `check.py`: reads `data/` only (json, PyMuPDF open), no writes, no network, no subprocess / eval / exec.
- `generate.py`: writes only under `--out` (default `./data`; `shutil.rmtree` of `out/{emails,attachments,eml}` first,
  so never point `--out` at a folder with other content) and a `tempfile` dir.
- `kestrel/scan.py`: one `subprocess.run(["pdftoppm", ...])`, a fixed argv, used only if PyMuPDF is missing.
- `catalog.py`, `emails.py`, `golden.py`, `fmt.py`, `render.py`: data + reportlab drawing; no I/O beyond the PDF target.
- No network calls, no `eval` / `exec` / `pickle` / env reads anywhere.
- Attachments D01–D17: no JavaScript, OpenAction, Launch or embedded files. `docs/*.pdf` hold only `/URI` link annotations.
- Data line endings are LF; the repo's `.gitattributes` (`* text=auto eol=lf`) keeps them.

**Dependencies:** `requirements.txt` is **unpinned** (`reportlab>=4.0`, `Pillow>=10.0`, `numpy>=1.26`, `pymupdf>=1.24`).
Resolved today: reportlab 5.1.3, pillow 13.0.0, numpy 2.5.5, pymupdf 2.2. **Odd:** pymupdf 2.2 pulls pymupdf4llm,
pymupdf_layout, onnxruntime 1.32.0, networkx, protobuf, PyYAML, psutil, tabulate (all from PyPI, not the bundle; heavy
for a PDF reader). Byte-identical output depends on these versions, so pin them (exact versions + hashes) in M1.

## 9. First build step (once decisions 1–3 are in)

M1 in `foundry/supplier-inbox/`, spec paths mapped:

| Spec path | Here |
|---|---|
| `tools/dataset/` (generate.py, check.py, kestrel/) | `foundry/supplier-inbox/tools/dataset/` |
| `data/` | `foundry/supplier-inbox/data/` (committed) |
| `pipeline/`, `agent/`, `evals/`, `cache/`, `db/schema.sql`, `infra/` | `foundry/supplier-inbox/<same>`; `db/` SQL also mirrored as `data/supplier-inbox/sql/` only if the site convention is preferred (chef decides) |
| `site/app/showcase`, `site/app/api/demo/*`, `site/lib` | `src/app/[locale]/work/...` via `src/lib/work.ts`, `src/app/api/supplier-inbox/*`, `src/lib/supplier-inbox/` |
| `.github/workflows/ci.yml` | `.github/workflows/supplier-inbox.yml`, `paths: foundry/supplier-inbox/**` |
| `.env.example` | `foundry/supplier-inbox/.env.example` (names only) |

Steps:
1. Copy the bundle's `kestrel-dataset/` into `tools/dataset/` and `data/` (bundle untouched); `pyproject.toml` + a pinned
   lock (versions in § 8); venv at `foundry/supplier-inbox/.venv`.
2. Regenerate into a temp folder (`generate.py --out <tmp>`), byte-diff against `data/`, then `check.py --data data`.
   Record any diff in `NOTES.md` (a version pin is the likely cause).
3. Exclusions, so the site build is unaffected:
   - `tsconfig.json` `exclude`: add `"foundry"`.
   - `eslint.config.mjs` `globalIgnores`: add `"foundry/**"`.
   - `.prettierignore`: add `foundry`.
   - `.vercelignore` (new): `foundry/`. Plus Vercel "Ignored Build Step" so pushes touching only `foundry/` don't deploy.
   - `.gitignore`: `.venv/`, `.pytest_cache/`, `.ruff_cache/` (`__pycache__/`, `*.pyc`, `.env*` already there).
   - `vitest.config.mts` already includes `src/**` only; no change.
4. Then `pnpm typecheck && pnpm lint && pnpm build` once (when no other agent is building) to prove the exclusions.
5. Report to the owner; M2 waits for G0 and decisions 3–4.
