# Milestone 2: the owner's portal steps

Click-through for the Foundry setup of the Supplier Inbox Copilot. You do these; the agent writes no Azure call until you
send back the short list in § 10. Portal labels and roles checked on Microsoft Learn on 2026-12-01 (sources at the end of
each step). Where this file and `SPEC.md` differ, this file wins. Placeholders: `<your Foundry resource>` = the Sweden
Central Foundry resource for this showcase (project `acme-invoice`), `<your resource group>`, `<tenant>` = your tenant id.

## 0. Before you start

- **Budget alert:** ✅ done 12-01, USD 15 on the resource group. It only emails; it never stops spend.
- **Region:** Azure portal → `<your Foundry resource>` → Overview → **Location = Sweden Central**. Content Understanding
  is not offered in Switzerland North, so the earlier Swiss resource can't be used.
- **Delete the Swiss resource** `supplier-invoice-resource`: Azure portal → it → Overview → Delete. It stays soft-deleted for
  a while; to drop it at once, the Foundry resources list → **Manage deleted resources** → Purge.
- **Never create** in this resource group: Azure AI Search / Foundry IQ, Cosmos DB, standard agent setup, hosted agents,
  Provisioned or Managed Compute deployments, fine-tuning, Fabric capacity. Basic agent setup only.

## 1. Check the project and your own access

1. [ai.azure.com](https://ai.azure.com), **New Foundry** toggle on → open project `acme-invoice`.
2. Azure portal → `<your Foundry resource>` → **Access control (IAM)** → **Role assignments**. You should hold
   **Foundry User** (may still show as *Azure AI User* during the rename), and so should the project's managed identity.
   The portal adds both when a subscription Owner creates the project in the UI. If either is missing: **+ Add** → Add role
   assignment → Foundry User → you (and, as *Managed identity*, the project).

- **Done when:** both assignments are listed. Copy back: nothing (the endpoint goes to § 9).

Source: [RBAC for Foundry](https://learn.microsoft.com/en-us/azure/foundry/concepts/rbac-foundry) (updated 2026-11-19).

## 2. Deploy the four models

Foundry (new) → **Build** → **Catalog** → **Model Catalog** → pick the model → **Deploy** → **Custom settings**:

| Deployment name (type exactly) | Model | Deployment type | Tokens per minute | Used for |
|---|---|---|---|---|
| `gpt-5.4-nano` | gpt-5.4-nano | Global Standard | 50K | triage |
| `gpt-5.4-mini` | gpt-5.4-mini | Global Standard | 50K | document reading (CU), agent, judge |
| `gpt-5.4` | gpt-5.4 | Global Standard | 30K | scoreboard comparison |
| `text-embedding-3-large` | text-embedding-3-large | Global Standard | 50K | Content Understanding mapping |

- In Custom settings: Deployment name, Deployment type, then the **Tokens per Minute Rate Limit** slider.
- Keep the default model version and the default guardrail (Microsoft.DefaultV2) on each. Leave dynamic quota off if shown.
- If a model isn't offered as Global Standard here, stop and tell the agent. Don't pick Provisioned (forbidden).
- **Done when:** **Build** → **Models** lists four deployments, status **Succeeded**. Copy back: names only if different.

Sources: [Deploy Foundry Models in the portal](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/deploy-foundry-models)
(updated 2026-11-24): needs Cognitive Services Contributor or higher (a subscription Owner has it); quota is TPM per
model per region.

## 3. Content Understanding default model mapping

One-time, per Foundry resource. CU needs one chat completion and one embeddings deployment mapped. The docs' examples and
our decision use **text-embedding-3-large**; CU also accepts -small and ada-002. **gpt-5.4-mini is on CU's supported
list; gpt-5.4-nano is not**, so nano is never mapped. CU bills embedding tokens only for labelled training examples, which
we don't use: expect about zero.

1. Open [Content Understanding Studio](https://aka.ms/cu-studio) → **Settings** (gear, top right) → **Add resource**.
2. Pick the subscription, `<your resource group>`, `<your Foundry resource>`.
3. **Leave "Enable auto-deployment for required models…" unticked** (it would create extra deployments).
4. **Next** → set the mappings → Save:

| Mapping (model or alias) | Deployment |
|---|---|
| `gpt-5.4-mini` | `gpt-5.4-mini` |
| `gpt-4.1` | `gpt-4.1` |
| `text-embedding-3-large` | `text-embedding-3-large` |
| `prebuilt-analyzer-completion` | `gpt-4.1` |
| `prebuilt-analyzer-completion-mini` | `gpt-5.4-mini` |
| `prebuilt-analyzer-embedding` | `text-embedding-3-large` |

- `prebuilt-analyzer-completion` is the alias `prebuilt-invoice` uses, and that analyzer accepts full-size models only
  (gpt-4.1, gpt-5.x; no mini / nano). It points at `gpt-4.1` (owner, 12-03) until gpt-5.4 quota arrives; then change it
  in `fops.toml` and re-run the command below.

- If Studio shows only two drop-downs (completion, embedding), pick the two deployments above.
- Alternative: skip this step and let the agent send the same mapping as one `PATCH /contentunderstanding/defaults`
  (API `2025-11-01`). It calls no model and costs nothing. **Done that way on 12-03:** the table lives in `fops.toml`
  (`[content_understanding.expected_defaults]`); `python -m fops cu-defaults` prints current vs target and a digest,
  `--go <digest>` sends the PATCH and logs it; `doctor` checks every key.
- **Done when:** `doctor` shows every mapping above as ok (or Studio shows them).

Sources: [Model deployment options for CU](https://learn.microsoft.com/en-us/azure/ai-services/content-understanding/concepts/models-deployments)
(updated 2026-10-19); [CU service limits, supported models](https://learn.microsoft.com/en-us/azure/ai-services/content-understanding/service-limits)
(updated 2026-11-11).

## 4. Application Insights, with daily caps

1. Foundry (new) → project `acme-invoice` → **Build** → **Agents** → **Traces** (top) → **Connect** → **Create new**:
   region Sweden Central, `<your resource group>`. (No Connect button? **Manage** → **Project details** → **Connected
   resources** → **Add connection** → Application Insights.)
2. Azure portal → **Log Analytics workspaces** → the workspace behind it → **Usage and estimated costs** → **Daily Cap**
   → On → **0.1 GB/day**.
3. Azure portal → the Application Insights resource → **Usage and estimated costs** → **Daily cap** → 0.1 GB/day too.
   For a workspace-based resource the lower of the two caps applies.

- Server-side tracing of prompt agents then starts by itself, no code. Reading traces needs Log Analytics Reader (an
  Owner has it).
- **Done when:** the Traces page shows "connected" and both caps read 0.1 GB/day.

Sources: [Set up tracing](https://learn.microsoft.com/en-us/azure/foundry/observability/how-to/trace-agent-setup)
(updated 2026-11-30; tracing GA for prompt agents); [Log Analytics daily cap](https://learn.microsoft.com/en-us/azure/azure-monitor/logs/daily-cap)
(updated 2026-01-09).

## 5. Guardrail with document attack detection

The default guardrail (Microsoft.DefaultV2) blocks the four core harms at Medium and user prompt attacks, but **document
(indirect) attack detection is off by default**. The agent needs it on, for em-019's planted instruction.

1. Foundry (new) → project `acme-invoice` → **Build** → **Guardrails** → **Create Guardrail**.
2. Keep the default controls. Add one: risk **Indirect attacks**, every intervention point it offers (for agents that is
   **Tool response**, preview), action **Annotate and block** → **Add control**.
3. **Next** (assign): **assign nothing now.** The agent `kestrel-inbox` gets it at M5; an assigned agent guardrail fully
   replaces the model's. Leaving the deployments on DefaultV2 keeps triage and document reading from being blocked on
   the planted fraud email. If the wizard insists on one target, pick `gpt-5.4`.
4. **Next** → name it `supplier-inbox-guardrail` → **Create**.

- Agent guardrails are **preview**. Creating one needs Foundry Account Owner or higher (a subscription Owner qualifies).
- **Done when:** `supplier-inbox-guardrail` is in the Guardrails list.

Sources: [Default safety policies](https://learn.microsoft.com/en-us/azure/foundry/guardrails/default-safety-policies)
(updated 2026-10-09); [Configure guardrails](https://learn.microsoft.com/en-us/azure/foundry/guardrails/how-to-create-guardrails)
and [Guardrails overview](https://learn.microsoft.com/en-us/azure/foundry/guardrails/guardrails-overview) (both updated 2026-11-30).

## 6. Build identity (for CI; local runs use your own sign-in)

The pipeline, agent setup and evals run as this identity in CI. No runtime / Agent Consumer identity: the public page
is replay-only, so nothing goes to Vercel.

1. Azure portal → **Microsoft Entra ID** → **App registrations** → **New registration**: name `supplier-inbox-build`,
   single tenant, no redirect URI → Register.
2. Azure portal → `<your Foundry resource>` (the **resource**, not the project) → **Access control (IAM)** → **+ Add** →
   Add role assignment → **Foundry User** → Members: *User, group, or service principal* → `supplier-inbox-build` →
   Review + assign.
3. **No client secret now.** CI logs in with OIDC at M6 (step 8), which needs none. Only if OIDC can't be used: then
   Certificates & secrets → New client secret (6 months, calendar reminder), value straight into GitHub Actions secrets
   as `FOUNDRY_CLIENT_SECRET`. Never in a file, a chat or this repo.

Why this role and this scope:
- **Foundry User** = build and test agents, upload files, create vector stores, run evaluations, call deployments. Its
  data actions are `Microsoft.CognitiveServices/*`, which also covers every Content Understanding call (analyze, create
  the two custom analyzers, set defaults). So no Cognitive Services User and no CU-specific role on top; Learn advises
  against Cognitive Services roles for Foundry work.
- **Resource scope**, because CU calls go to the resource endpoint, not the project's; a project-scope assignment would
  cover agents and evals but, as the agent reads the docs, not CU.
- Not needed in the MVP: Foundry Agent Consumer (live visitors only), Foundry Project Manager (publishing an agent as an
  app), Contributor (no resource is created by code).
- **Done when:** the resource's IAM lists `supplier-inbox-build` as Foundry User. Copy back: nothing (its ids go to
  GitHub at M6).

Sources: [RBAC for Foundry](https://learn.microsoft.com/en-us/azure/foundry/concepts/rbac-foundry) (updated 2026-11-19);
[AI + ML built-in roles](https://learn.microsoft.com/en-us/azure/role-based-access-control/built-in-roles/ai-machine-learning)
(updated 2026-11-26: Foundry User `dataActions: Microsoft.CognitiveServices/*`); [Secure CU](https://learn.microsoft.com/en-us/azure/ai-services/content-understanding/concepts/secure-communications)
(updated 2026-10-19: the CU Reader / Contributor / Owner roles, an alternative we don't need).

## 7. Sign in on your machine for local runs

Local scripts use `DefaultAzureCredential` with your own Azure CLI sign-in: no secret on disk. Your CLI is signed in to
another account now, so add this tenant (your other sign-in stays):

```powershell
az login --tenant <tenant>
az account show --query "{tenant:tenantId, user:user.name}"   # check which account is active; prints no secret
```

- The scripts will ask for a token in `FOUNDRY_TENANT_ID` explicitly, so you don't have to switch the CLI's default
  subscription back and forth. If you prefer: `az account set --subscription <subscription>` before a run.
- Your account already has Foundry User (step 1), which is all a local run needs.
- Don't set `AZURE_CLIENT_ID` / `AZURE_TENANT_ID` / `AZURE_CLIENT_SECRET` on this machine: `DefaultAzureCredential`
  would pick them up before your CLI sign-in. That's why our names are `FOUNDRY_*`.
- **Done when:** `az account get-access-token --tenant <tenant> --query expiresOn` prints a time (only the expiry, no
  token).

Source: [Local development with developer accounts](https://learn.microsoft.com/en-us/azure/developer/python/sdk/authentication/local-development-dev-accounts)
(updated 2026-06-18).

## 8. Later (M6): GitHub OIDC for CI, gate G6

Not now. When the agent writes the CI workflow: Entra → App registrations → `supplier-inbox-build` → **Certificates &
secrets** → **Federated credentials** → **Add credential** → *GitHub Actions deploying Azure resources*: the vosk.dev
repo, entity **Branch** `main`, and a second credential for **Pull request**. Then GitHub → repo **Settings** → Secrets
and variables → Actions: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` (ids, not secrets; used only by
`azure/login`).

Source: [GitHub Actions with OIDC](https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect)
(updated 2026-11-04).

## 9. What to put where

Local file: **`foundry/supplier-inbox/.env.local`** (git-ignored by `.env*`; separate from the site's `.env.local`). The
agent never opens, reads or prints any `.env*` file; its scripts load it and never log a value. You fill the values.

| Name | Value from | Local `.env.local` | GitHub Actions (M6) | Vercel |
|---|---|---|---|---|
| `FOUNDRY_PROJECT_ENDPOINT` | Foundry (new) → project `acme-invoice` → home / Overview → **Project endpoint** (`https://<your Foundry resource>.services.ai.azure.com/api/projects/acme-invoice`) | yes | variable | **no** |
| `FOUNDRY_RESOURCE_ENDPOINT` | the same URL up to `.services.ai.azure.com/` (CU calls) | yes | variable | **no** |
| `FOUNDRY_TENANT_ID` | Entra ID → Overview → Tenant ID | yes | variable | **no** |
| `FOUNDRY_CLIENT_ID` | App registrations → `supplier-inbox-build` → Application (client) ID | not needed | variable | **no** |
| `FOUNDRY_CLIENT_SECRET` | only if OIDC isn't used (step 6.3) | **never** | secret | **no** |
| `MODEL_TRIAGE`, `MODEL_REASON`, `MODEL_EMBED`, `MODEL_JUDGE` | deployment names; the code defaults to `gpt-5.4-nano`, `gpt-5.4-mini`, `text-embedding-3-large`, `gpt-5.4-mini` | only if your names differ | variable | **no** |

- The `gpt-5.4` comparison deployment gets its variable with the eval code (M6).
- Replay-only launch: **no Azure value goes into Vercel.** Live mode would first need an Agent Consumer identity and a
  CLAUDE.md § Stack amendment.
- Not needed: `APPLICATIONINSIGHTS_CONNECTION_STRING` (server-side tracing is automatic), any API key (agents don't
  accept keys; we use Entra only).

## 10. What to send back to the agent

Only non-secret facts, in chat:

- "Location Sweden Central, Swiss resource deleted."
- "Deployments done" (plus the names, only if different from § 2).
- "CU mapping done in Studio", or "agent, do the CU PATCH".
- "App Insights connected, caps 0.1 GB."
- "Guardrail `supplier-inbox-guardrail` created, unassigned."
- "Build identity has Foundry User on the resource."
- "Signed in to the tenant; `.env.local` filled."

No ids, endpoints, keys or secrets in chat; the tenant id isn't secret but the agent doesn't need it. The agent then
proposes the M2 acceptance check (one tiny Responses call per chat deployment, a few cents) and waits for your yes.

## 11. Expected cost

- **Nothing is billed while idle:** deployments charge per token, CU per page, App Insights per GB ingested (capped);
  the guardrail and the app registration are free.
- M3 to M6 together (about 22 pages per pass, 30 triage calls, 20 agent answers per eval run, a few re-runs): **about
  USD 5–10**. Every paid run is announced with its call and page count and waits for your yes.
