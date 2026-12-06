# Supplier Inbox Copilot: the secret live-demo page (design, 2026-12-04)

Owner's decision (12-04): the public showcase stays the recorded replay plus a YouTube video; a **secret page runs the
pipeline live** when a client appears. The drafted reply with Approve / Reject is in. Test runs are asked one by one.

Design only: nothing built, no Azure or Vercel call, no `.env*` file opened, no account names, ids or endpoints here.
Docs read today: Vercel (Azure OIDC page of 2026-09-18, OIDC, Functions limits, Python runtime) and Learn (Foundry RBAC
and agent endpoint authorization of 2026-11-18, built-in role definitions, workload identity federation, Content
Understanding security). **To verify** marks what no doc or run confirmed. **Build it after M4, M5 and M7.**

## Part 1. For the owner

### 1. What the client sees in the call

You send one link. The client sees the Kestrel inbox of the public replay, marked "Live", with the link's budget left.

```
+--------------------------------------------------------------------------------------------+
| Kestrel supplier inbox · LIVE (figures illustrative)   budget left $0.82 · link ends 12-11  |
+---------------------------+----------------------------------------------------------------+
| 8 sample emails           |  [ RUN THIS EMAIL ]   est. $0.04 · about 20 s                  |
|  > Overcharge INV-2041    |----------------------------------------------------------------|
|    Bank-detail change     |  1 Triage      done   gpt-5.4-mini   1.3 s   $0.0013           |
|    ...                    |  2 Read PDF    running  prebuilt-invoice / gpt-4.1   8 s ...   |
|---------------------------|  3 Reconcile   waiting  (code, no model)                       |
| Paste an email            |  4 Answer      waiting                                         |
| Drop one PDF (5 pages max)|  5 Draft reply waiting          [Approve] [Reject]             |
+---------------------------+----------------------------------------------------------------+
| Run summary: 5 steps · 21.4 s · 11,930 tokens in / 1,480 out · $0.036 · 0 throttles         |
+--------------------------------------------------------------------------------------------+
```

- **Pick a sample, paste an email or drop one PDF.** One button, "Run this email", with its estimated cost and time.
- The five stages fill in as they finish: triage chips, then the PDF next to the fields read from it, then the flags
  against earlier quotes and orders, then the agent's answer with citations, then the drafted reply.
- Each stage row shows what you asked to understand: the model or analyzer, seconds, tokens in / cached / out, cost,
  and a "throttled, waited N s" note when Azure made us wait. Reconcile shows "code, no model, $0".
- **Approve / Reject** changes only the screen; the page says "Nothing is sent" and what a real build would do next.
- "Ask the inbox": the client types a question, the agent answers with citations and its tool steps. The run summary
  adds it all up. Cost is our estimate at the rates fops uses; Azure's bill is final.
- Wrong, expired or used-up link: one plain line, "This demo link is not active", and nothing else.

### 2. How it is kept safe (short version)

- **Off by default.** You switch it on for the call (`fops live on --minutes 90`) and it switches itself off.
- **One link per prospect**, made by you with `fops live mint`. It expires (7 days by default), carries its own spend
  cap and run count, and can have a 6-digit passcode you say on the call. You can revoke it in one command.
- **Money is checked before Azure is called.** Each run's worst-case cost is reserved against the link's cap and the
  day's cap; over either, the run is refused. Azure has no hard spending stop, so low model quotas stay the backstop.
- **No Azure password or key anywhere** (section 3), and **nothing the client pastes or uploads is stored by us.**

**You have to agree to:** the CLAUDE.md Stack amendment in section 6 (a second Vercel project, an Azure identity with
no secret, one new Supabase login), one line on /privacy (section 5), and the four open questions at the end.

## Part 2. For the engineer

### 2. Access and limits

| Control | Design |
|---|---|
| Route | `src/app/demo/supplier-inbox/` on the site: a layout of its own like `/lp/*` (no nav, footer, GTM, consent card or live chat; the proxy matcher skips `demo/`). `robots: noindex, nofollow` plus an `X-Robots-Tag` header; not in the sitemap, not in `work.ts`, linked from nowhere, **not** named in robots.txt (that would advertise it). `notFound()` while `NEXT_PUBLIC_SUPPLIER_INBOX_LIVE_URL` is unset. The page is static and holds no secret |
| Link | `…/demo/supplier-inbox#t=<token>`: 32 random bytes, base64url, in the **URL fragment**, so it never reaches a server log, a referrer or analytics. The page reads it, removes it from the address bar (`history.replaceState`), keeps it in memory and sends it as `Authorization: Bearer` |
| Mint | `fops live mint --days 7 --cap 1.00 --runs 15 [--passcode]` writes one row to `supplier_inbox_demo.live_links` as the loader role: **SHA-256 of the token**, expiry, caps, an optional scrypt passcode hash (5 wrong tries lock the link). The prospect's name stays in a git-ignored local file, not in the database. Recommended over a signed token: no signing secret to hold, revocation is one row, and the caps must live in the database anyway |
| Kill switches | (1) `live_settings.enabled_until`, set by `fops live on / off`: instant, and off unless you opened a window. (2) `SUPPLIER_INBOX_LIVE_ENABLED` in the live project's env: needs a redeploy. (3) Azure: delete the role assignment or the federated credential; tokens already issued die within about an hour |
| Spend caps | Before any Azure call the service calls `fn_live_reserve(link, worst_usd)`: one advisory lock, then checks window open, link valid, link cap, day cap (all links), per-run ceiling and concurrency, and books the **worst case**. `fn_live_settle` replaces it with the actual cost; a crashed run keeps its worst case. Refusals return 402 with the reason. Estimate and worst case come from `fops.prices` (worst = observed max per analyzer × 1.5, the T1b fix; that fix is a precondition). **Defaults:** per run ≤ $0.25 worst case; per link $1.00 and 15 runs; per day $3.00; one run at a time per link, two in all |
| Rate limits | Per link in Postgres: one run start per 5 s, 10 questions per run. Calls without a valid token: 404 before any database write, plus the usual per-instance IP limiter (per CNV-001 that one only blunts noise; it is not the spend control) |
| Input limits | Email text ≤ 8,000 characters, control and invisible characters refused (the `cleanText` rules of the live chat). One file, **PDF only**: first bytes `%PDF-`, ≤ 2 MB (Vercel's body limit is 4.5 MB), not encrypted, **≤ 5 pages counted before the paid call** (Content Understanding bills per page, and a small file can hold hundreds of blank pages). The page count is itself a parse of a hostile file: time-box it, cap memory, catch every error. Office cost review lessons applied: check content not file name, bound the declared size and the real size, never echo a file name or pasted text into a log or an error |
| Hostile text | A pasted email is untrusted input to a model. The agent has no action tool, the draft is never sent, output is rendered as plain text (no HTML, no live links), and the deployment keeps the guardrail with indirect-attack detection. An uploaded file never enters the shared vector store (project files are visible to every caller of the project, per Learn); the agent gets the live case through the `get_case` tool result |

**Where the counters live: Postgres, not memory.** A serverless instance loses its memory on a cold start and two
instances don't share it, so an in-memory cap is not a cap. Tables `live_links`, `live_runs`, `live_calls` and
`live_settings` go into `supplier_inbox_demo`, reached by a new role **`supplier_inbox_live`**: `EXECUTE` on three
`SECURITY DEFINER` functions (`fn_live_open`, `fn_live_reserve`, `fn_live_settle`), no table grant, otherwise hardened
like the readers (`nobypassrls`, `noinherit`, connection limit 3, `statement_timeout` 5 s, Session pooler 5432). Chef
writes it; denials proven on real rows; `get_advisors` zero lints. A few KB a month.

### 3. Azure auth from Vercel

| Option | Long-lived secret | Works with | Verdict |
|---|---|---|---|
| **(a) Vercel OIDC → Entra workload identity federation** | **None.** Vercel gives each function a signed token (2 h life) in the `x-vercel-oidc-token` header; Entra swaps it for an access token (about 1 h) | Everything that takes an Entra token: Responses, the agent endpoint, Content Understanding. On all Vercel plans | **Recommended** |
| (b) Service principal + client secret | A secret in Vercel env, valid up to 2 years, usable from anywhere if it leaks | The same | Only if (a) fails its spike |
| (c) API keys | A key in Vercel env that grants **full access with no role limits** (Learn) | Models and CU only. **Agent endpoints do not accept keys** (Learn) | No. fops never uses keys |

Details of (a):

- **Identity:** a **user-assigned managed identity** in the Foundry resource group, with one federated credential. Entra
  supports federated credentials on managed identities and on app registrations (max 20 each). The managed identity is
  preferred because nobody can ever add a client secret to it, and it needs no Entra directory rights to create. An app
  registration (what Vercel's page shows) is the fallback.
- **Federated credential:** issuer `https://oidc.vercel.com/<team-slug>` (issuer mode "Team"); subject
  `owner:<team-slug>:project:<live-project-name>:environment:production`; audience `https://vercel.com/<team-slug>`
  (the default audience of the header token; `api://AzureADTokenExchange` needs Vercel's Node helper). Entra matches
  these exactly, no wildcards, and a typo fails silently at the first exchange. Only the **production** environment of
  **that one project** can become the identity: previews and the site project cannot.
- **Code:** `azure.identity.ClientAssertionCredential(tenant_id, client_id, lambda: <header token>)`; azure-identity
  is already in the foundry lock, and the two scopes are the ones fops uses. Retry the first exchange: a new federated
  credential takes minutes to propagate (`AADSTS70021`).
- **Roles, least privilege:**
  - **Never `Foundry User`** for this identity: its definition includes `accounts/listkeys/action`, so it could read
    the resource's keys, and its data actions are `Microsoft.CognitiveServices/*`.
  - Agent calls: **`Foundry Agent Consumer`** (one data action, `…/AIServices/endpoints/interact/action`) at **project
    scope** (CLI only; the portal assigns it at account scope).
  - Document reading: **`Cognitive Services Content Understanding Reader`** on the Foundry resource (analyze and read;
    cannot create, change or delete analyzers).
  - Triage, summary and draft are plain Responses calls with no agent. Learn: that needs `…/AIServices/agents/write`,
    which also allows changing agents in the project. Use a **custom role with that one data action and no
    control-plane action**, at project scope; accepted because the project holds only this demo. Exact action names
    **to verify** with `az provider operation show` (free, read-only) in the spike.
  - No subscription role, no Contributor, no deployment or quota rights.

### 4. Runtime

A run without a PDF takes 3–8 s; an invoice page 11–77 s at today's 10K TPM, a few seconds at 50K. Vercel functions
(Python and Node alike): Hobby 300 s default and maximum, Pro up to 800 s. One run with one PDF fits either plan.

| Option | New packages | For | Against |
|---|---|---|---|
| A. Node route handlers in the site, calls ported to TypeScript | None needed: the token swap is one `fetch`, Foundry is REST. (Vercel's sample uses `@azure/identity` + `@vercel/oidc`) | One deployment; the site's existing patterns | **Every pipeline rule exists twice** (adapter, tables, reconcile, draft checks), and the gates are measured on the Python. The Azure identity sits in the site's production deployment, where any route could use it. About 3–4 more agent-days and double upkeep |
| **B. A second Vercel project from this repo, root `foundry/supplier-inbox`, Python 3.12** | No npm package. Python: one Postgres driver (`psycopg`, exact pin, which M4's `store.py` needs anyway). A bare ASGI app, no web framework | **The code that passed the gates is the code that runs.** The site deployment holds no Azure identity and its build cannot be broken by Python. The OIDC subject names only this project | A second project to look after (env, a `live.` subdomain, CORS for the site's origin). Bare ASGI streaming on Vercel and cold start with the Azure SDKs are **to verify** |
| C. A small service in Azure (Container Apps or Functions with a managed identity) | An Azure deploy pipeline | Cleanest Azure auth | New Azure resources and a second cloud to deploy to, against "no container, nothing bills while idle"; Vercel still needs a way to call it |

**Recommended: B**, behind a half-day free spike on a throwaway deployment: a streamed response from a bare ASGI app,
the header token swapped for an Entra token, one free `GET` of the project's deployments. If it fails, fall back to A
with a parity test (cached raw results through the TypeScript, compared with the Python's cached records). A local
`fops lab` (L1 in the 12-03 plan) stays a screen-share backup either way.

- **Shape:** `POST /run` returns `text/event-stream` and runs triage → read → reconcile → answer → draft in one request: an
  event per stage start and result (with its telemetry row), a heartbeat every 10 s (idle HTTP/1.1 connections get
  cut). `POST /ask` streams a follow-up answer; `POST /open` checks the link. The browser reads with `fetch`, not EventSource.
- **No server-side run state.** The browser keeps the run result and sends the case back with a question; the server
  re-validates it against the pipeline's schema. So no content is ever stored.
- **fops seams needed:** a credential provider (CLI today, client assertion here; M6's CI needs the same seam), a
  ledger sink (`ledger.jsonl` today, `fn_live_settle` rows here), and `run_one(email, pdf)` with no disk cache. The
  per-call guard, retries and prices stay. `.vercelignore` still keeps `/foundry/` out of the **site** project.

### 5. Data

- **Stored by us:** per link, its hash, expiry and caps. Per run and per call: time, stage, operation, model or
  analyzer, milliseconds, tokens, pages, cost, status, the link id. **Never:** email text, file bytes or names,
  extracted fields, answers, IP addresses. Logs carry the same fields only; errors by code and status, never the
  message body. Rows are deleted after 90 days.
- **Uploaded files** live only in the function's memory for the run: no disk, no Blob, no Supabase. Responses calls
  keep `store: false`. Azure holds a Content Understanding result for a while: delete it after reading if the API
  offers that, and name Azure's retention and its abuse-monitoring storage in the copy (both **to verify**).
- **The client sees** a line above the drop zone: "Use a sample or a non-confidential document. It is processed on
  Microsoft Azure in the EU and is not stored by vosk.dev." /privacy gets the same sentence.

### 6. CLAUDE.md Stack amendment (text to agree) and env vars

> _Amended 2026-12-xx (owner):_ the Supplier Inbox **live demo** runs in a **second Vercel project** built from
> `foundry/supplier-inbox/` (Python), separate from the site. It reaches Microsoft Foundry through **Vercel OIDC
> federation to a managed identity: no client secret and no API key exists**. That identity holds only Foundry Agent
> Consumer and a one-action custom role on the showcase's Foundry project and Content Understanding Reader on its
> resource; never Foundry User, never a subscription role. Its only database credential is `supplier_inbox_live`
> (execute on three functions of `supplier_inbox_demo`). The **site deployment holds no Azure identity and no Azure
> endpoint**; it gets one public value, the live service's URL. The public showcase stays replay-only. The live page
> (`/demo/supplier-inbox`) is unlisted, opens only with a link the owner mints, and runs only inside a window the
> owner opens.

| Where | Name | What |
|---|---|---|
| Live project | `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` | ids of the tenant and the managed identity (not secrets; still never in a repo file) |
| Live project | `FOUNDRY_PROJECT_ENDPOINT`, `FOUNDRY_RESOURCE_ENDPOINT` | as fops uses |
| Live project | `SUPPLIER_INBOX_LIVE_DATABASE_URL` | `supplier_inbox_live`, Session pooler 5432. **The only long-lived secret in the design** |
| Live project | `SUPPLIER_INBOX_LIVE_ENABLED`, `SUPPLIER_INBOX_LIVE_ORIGIN` | `1` = on; the one origin CORS allows |
| Site | `NEXT_PUBLIC_SUPPLIER_INBOX_LIVE_URL` | the live service's URL; unset = the page is a 404 |
| Owner's machine | `SUPPLIER_INBOX_LOAD_DATABASE_URL` (M4's loader) | used by `fops live mint / on / off / report` |

### 7. Build chunks, test runs, owner steps

| Chunk | What | Agent-days | Paid test runs (each asked per run) |
|---|---|---|---|
| L0 spike | Throwaway Python project: streaming, OIDC swap, one free GET; read the exact data-action names | 0.5 | 0 |
| L1 fops seams | Credential provider, ledger sink, `run_one`, offline tests with fakes | 1.5 | 0 |
| L2 database | Tables, three functions, role, retention; PGlite tests of every refusal; denials on real rows | 1 | 0 |
| L3 service | ASGI app: open / run / ask, link and passcode check, reserve / settle, input limits, SSE | 2 | 3 runs without a PDF ≈ $0.01; 3 one-page invoices ≈ $0.06–0.10 |
| L4 page | `/demo/supplier-inbox` on the M7 components: stage rows with telemetry, upload, Approve / Reject, summary | 2–2.5 | 0 (built against a recorded stream) |
| L5 owner tools | `fops live mint / on / off / revoke / report` | 0.5 | 0 |
| L6 review | hunter: caps under concurrency, hostile PDFs, token handling, CORS; fixes; rehearsal | 1 | Rehearsal: 8 samples + 2 uploads + 6 questions ≈ $0.35–0.60 |

**About 8.5–9 agent-days. Paid tests about $0.5–0.7 at today's figures** (triage ~$0.0013 an email, a one-page invoice
$0.02–0.03 on gpt-4.1, a draft or summary ~$0.003; an agent answer ~$0.02–0.05 is **unverified** until M5 runs).

**Owner steps, in order:** (1) raise gpt-4.1 to 50K TPM; (2) create the Vercel project (root `foundry/supplier-inbox`,
OIDC issuer mode Team, a `live.` subdomain); (3) in Azure: create the managed identity, add the federated credential
with the three values of section 3, create the custom role, assign the three roles (Agent Consumer at project scope
by CLI); (4) paste chef's DDL and set the `supplier_inbox_live` password; (5) set the env vars in both projects;
(6) agree the Stack amendment and the /privacy line; (7) rehearse with one link before the first client.

### Open questions

1. **Second Vercel project (Python) or a TypeScript port inside the site?** Recommended: the second project, decided
   by the L0 spike. It keeps one implementation and keeps the Azure identity out of the site.
2. **Managed identity or app registration?** Recommended: managed identity. It needs Contributor on the resource
   group; if your account in that tenant lacks it, use the app registration, as Vercel's page shows.
3. **Caps, and does minting a link count as your "go"?** Recommended: yes, a link is your approval up to its cap: $1.00
   and 15 runs per link, 7 days, $3.00 a day, a 90-minute window per call. Build and test runs stay asked one by one.
4. **May a client upload their own document, or samples and pasted text only?** Recommended: allow one PDF of up to 5
   pages with the "non-confidential" line; samples-only is the safe start if you'd rather wait for the security review.

_Amended 2026-12-04 (owner's suggestion): runtime = Vercel Function in the site, Node.js; Supabase = spend counter + run log; option A superseded pending the owner's OK; see 2026-12-04-foundry-case.html._
