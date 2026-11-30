# Microsoft Foundry showcases

Two showcases on one Foundry platform, planned 2026-11-30. Docs only: nothing is built or deployed yet.
Status and prices come from [`research-2026-11-30.md`](research-2026-11-30.md) (cited below as R + section); re-check a
preview feature before relying on it.

## What's here

| Path | What |
|---|---|
| [`research-2026-11-30.md`](research-2026-11-30.md) | Current Foundry facts: status per feature in Sweden Central, prices, cost floor, unverified items |
| [`delay-desk/README.md`](delay-desk/README.md) | **Freight delay desk**: a multi-agent run from a "vessel X is N days late" alert to approved customer emails. Build roadmap M0–M8 |
| `board-pack/` | The board-pack analyst showcase (written separately; may still be in progress) |

## Shared platform

Both showcases run on the same pieces, set up once (gates G0–G6 below).

| Piece | Choice | Why / source |
|---|---|---|
| Foundry project | The owner's Sweden Central project, "Foundry (new)" portal, new-style endpoint (`…/api/projects/<project>`) | The only EU region with Claude (R: Sweden Central checklist) |
| Orchestration | **One hosted agent per showcase** (Microsoft Agent Framework, Python, declarative workflow) calling prompt agents | Portal workflows retire **2026-12-01** (R: Changes the plan 1) |
| Prompt agents | gpt-5.4-nano / gpt-5.4-mini (not gpt-5-mini/nano: no OpenAPI / MCP) | R: Tool support per model |
| Claude | Messages API on the Foundry resource, called from the hosted agent; never a prompt agent's model | R: Changes the plan 2 |
| Auth from outside Azure | **Entra service principal**, role **Foundry User**, client secret, scope `https://ai.azure.com/.default`. Keys don't work for Agent Service or Evaluations | R: Changes the plan 3 |
| MCP host | One host for both showcases' closed tool servers (where: decision D2 in the delay desk doc). Flat schemas only, streamable HTTP, key header through a project connection | R: Platform, MCP tool |
| Retrieval | File search (Microsoft-managed vector store, free ≤ 1 GB). Not AI Search Basic (~$74/month) | R: Retrieval |
| Eval harness | One golden-set runner, a code evaluator (figures to the cent), built-in agent evaluators, a model scorecard, cloud red teaming on small samples | R: Evals in CI |
| CI gate | `azd ai eval run show --fail-on pass-rate=0.8` from GitHub Actions with OIDC | R: Evals in CI |
| Tracing | Application Insights through OpenTelemetry (GA status unconfirmed) | R: Control |
| Cost control | Subscription budget alert (G0), Foundry governance cost view (budgets there are preview), a site-side daily cap, Log Analytics daily cap | R: Control; Cost floor |
| Site | A `/work` showcase per agent, hidden until its settings exist (the `isCeoDigestConfigured` pattern in `src/lib/work.ts`); replay first, live runs only behind a server route with a daily cap | `src/lib/ceo-digest/config.ts`, ADR-0005 |

**Data and region.** Every dataset is synthetic. Claude runs as Global Standard only, and some Sonnet 5.5 / Haiku 5.5
versions run on Anthropic's own infrastructure, so prompts may be processed outside the EU (R: Claude data location).
That is acceptable here because nothing real goes in; it would not be for a client's data.

**Budget.** About **$130 a month** at 700 runs (200 demo + 500 eval), of which ~$100 model tokens, ~$15 eval judges,
~$16 hosted agent (R: Cost floor). Idle cost is near zero: prompt agents bill tokens only, a suspended hosted agent
bills nothing. The unclear "Observability – Evaluations tokens" meter is why red teaming stays at small samples.

## Env var names

No value is ever written in a file. The owner sets every value; the agent never sees a secret.

| Name | Where | What |
|---|---|---|
| `FOUNDRY_PROJECT_ENDPOINT` | hosted agent, CI, Vercel (live runs only) | The project endpoint |
| `FOUNDRY_RESOURCE_ENDPOINT` | hosted agent | The Foundry resource base, for the Claude Messages API |
| `FOUNDRY_TENANT_ID`, `FOUNDRY_CLIENT_ID` | Vercel (live runs only) | The site's service principal (G4) |
| `FOUNDRY_CLIENT_SECRET` | Vercel only, server-only (live runs only) | Its client secret; never in a repo, a log or client code |
| `FOUNDRY_CLAUDE_KEY` | hosted agent secret, only if the Messages API can't take the agent's identity (check in M4) | Claude inference key |
| `FOUNDRY_MCP_KEY` | MCP host secret + the Foundry project connection | The MCP server's key header |
| `FOUNDRY_DAILY_CAP_USD` | Vercel (live runs only) | Site-side daily spend cap, like `CHAT_DAILY_CAP_USD` |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | hosted agent, MCP host | Tracing (G3) |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | GitHub repository variables (G6) | OIDC login for CI; ids, not secrets |

Per showcase names (agent name, n8n webhook) are in each showcase's doc. **Any `FOUNDRY_*` in Vercel is a new
credential: it needs an owner-agreed amendment to `CLAUDE.md` § Stack first** (decision D4 in the delay desk doc). The
replay needs none.

## Owner gates for the shared platform

Each ⛔ line is the owner's; the agent prepares, checks and documents. Portal labels as of 2026-11-30.

- **G0 ⛔ OWNER: budget alert on the subscription, before any deployment.**
  Azure portal → Cost Management + Billing → Cost Management → Budgets → scope: the subscription → + Add.
  Reset period Monthly, amount **$150**. Alert conditions: Actual 33 % (≈ $50), Actual 80 %, Actual 100 %, Forecasted
  100 %; alert recipients: the owner's email. A budget alerts only; it never stops spend.
- **G1 ⛔ OWNER: confirm the subscription is pay-as-you-go with a card** (Claude is billed through the Marketplace; free
  trial, credit-only, student and CSP subscriptions can't use it; the $200 credit can't pay for it. R: Changes the plan 4).
  Azure portal → Subscriptions → the subscription → Overview: offer "Pay-As-You-Go"; Cost Management + Billing →
  Payment methods: a card on file. A free trial needs "Upgrade" first.
- **G2 ⛔ OWNER: model deployments in the project.** Foundry portal → the project → Models + endpoints (or "Deploy model")
  → Global Standard. Deployment names (the code uses these):

  | Deployment name | Model | Used by |
  |---|---|---|
  | `gpt-5.4-nano` | gpt-5.4-nano | intake; scorecard |
  | `gpt-5.4-mini` | gpt-5.4-mini | analyst; scorecard |
  | `gpt-5.4` | gpt-5.4 | planner; scorecard |
  | `o3` | o3 | planner candidate (scorecard) |
  | `claude-haiku-5-5` | Claude Haiku 5.5 | writer default (accept the Marketplace terms on first deploy) |
  | `claude-sonnet-5-5` | Claude Sonnet 5.5 | writer candidate (scorecard) |
  | `text-embedding-3-small` | text-embedding-3-small | file search, if the vector store asks for a deployment |

  Set a low tokens-per-minute quota on each (enough for one run at a time); raise later if needed.
- **G3 ⛔ OWNER: Application Insights connected to the project.** Azure portal → Create → Application Insights
  (workspace-based, Sweden Central). Its Log Analytics workspace → Usage and estimated costs → Daily cap ≈ 0.2 GB.
  Foundry portal → the project → Tracing (Observability) → Connect → pick it.
- **G4 ⛔ OWNER: the site's service principal** (needed only for live runs, D4). Entra admin center → App registrations →
  New registration (single tenant, no redirect URI) → Certificates & secrets → New client secret (6 months, put a
  calendar reminder) → the value goes straight into Vercel env as `FOUNDRY_CLIENT_SECRET`, nowhere else. Then the
  Foundry project → Access control (IAM) → Add role assignment → **Foundry User** → the app. Tenant and client ids go to
  `FOUNDRY_TENANT_ID` / `FOUNDRY_CLIENT_ID`.
- **G5 ⛔ OWNER: decisions D1–D7** (and D8) in [`delay-desk/README.md`](delay-desk/README.md#owner-decisions). They
  bind the board-pack showcase too: same repo, same MCP host, same live-or-replay rule.
- **G6 ⛔ OWNER: GitHub OIDC for CI** (after D1 names the repo). Entra → App registrations → a second app for CI →
  Certificates & secrets → Federated credentials → GitHub Actions: the repo, entity "Branch" `main` and a second one for
  "Pull request". Role assignments: **Foundry User** on the project (evals), and on the resource group the least role
  that deploys the hosted agent and the MCP host (Contributor unless M2 proves a narrower one). Repository variables
  `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`.

Order: G0 → G1 → G2 → G3 before M2; G5 before M1; G6 before the first deploy (M2); G4 only when live runs are agreed.

## Rules that hold for every Foundry showcase

- Synthetic data only, labelled "Synthetic data" (`data: "synthetic"`), kept apart from the client freight report.
- Closed tools over an engine (ADR-0005): no text-to-SQL; every figure a tool returns is the engine's; a code check
  compares every figure in an output with the tool results before anything leaves.
- MCP schemas are flat: no `anyOf` / `allOf`, no multi-type or nullable fields. Optional means "may be left out", with a
  default; Zod unions and `.nullable()` are flattened before export (R: MCP tool).
- Anything that sends (email, a log row) needs a human approval and stays inside the demo inbox.
- No AI attribution on the site or in its copy; naming a model as a design choice is fine.
