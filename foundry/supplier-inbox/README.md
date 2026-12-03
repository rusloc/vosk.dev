# Supplier Inbox Copilot

A Microsoft Foundry showcase for vosk.dev. A fictional distributor's supplier mailbox (Kestrel Supply Co.: 30 emails,
17 PDFs, two weeks of November 2026, all synthetic) goes through a Foundry pipeline: triage, document reading,
reconciliation against earlier quotes and orders, flags, and an agent that answers with citations. Every stage is scored
against hand-built golden files.

This folder is not part of the Next.js site: it is excluded from `tsconfig.json`, ESLint, Prettier and the Vercel upload
(`.vercelignore`). The site gets only the showcase page and its server routes under `src/` (milestone 7).

- Spec: [`docs/SPEC.md`](docs/SPEC.md) (the owner's bundle, copied as delivered), with
  [`docs/showcase-prototype.md`](docs/showcase-prototype.md) and [`docs/architecture.png`](docs/architecture.png).
- Pre-build review, conflicts with the repo rules and the decisions: `.log/report/2026-12-01-supplier-inbox-review.md`.
  Where it and the spec differ, the review wins. Deviations from the spec: [`NOTES.md`](NOTES.md).

## Layout

```
foundry/supplier-inbox/
  README.md  NOTES.md  pyproject.toml  requirements.lock
  docs/            SPEC.md, showcase-prototype.md, architecture.png
  tools/dataset/   the supplied generator: generate.py, check.py, kestrel/, requirements.txt, README.md
  data/            generator output, committed (emails/, eml/, attachments/, golden.jsonl, qa.jsonl, ...)
  fops.toml        project config for the control node: env names, model roles, spend cap, CU analyzers, stages
  fops/            the control node (python -m fops): config, Foundry client, ledger, cache, plans, doctor, tests
  pipeline/        triage.py, read_documents.py, adapter.py, tables.py, checks.py; prompts/, schemas/, analyzers/, tests/
  cache/           committed results for replay + ledger.jsonl (created by the first paid run)
  tools/lock.py    hashed lock lines from the PyPI JSON API
```

Later milestones add `agent/`, `evals/`, `db/`, `infra/` here, and
`.github/workflows/supplier-inbox.yml` (paths `foundry/supplier-inbox/**`) at the repo root.

## Setup and the dataset check

Python 3.12. The venv lives in `.venv/` here (git-ignored). Windows, PowerShell, from `foundry\supplier-inbox`:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install --require-hashes -r requirements.lock
.venv\Scripts\python.exe -I tools\dataset\check.py --data data          # OK 126 checks passed
```

Regenerate (only after changing `tools/dataset/kestrel/*.py`), then check and diff:

```powershell
Push-Location tools\dataset
..\..\.venv\Scripts\python.exe -E -s generate.py --out ..\..\data
Pop-Location
.venv\Scripts\python.exe -I tools\dataset\check.py --data data
git status -- data                                                       # nothing changed = reproducible
```

`generate.py` deletes `data/emails`, `data/eml` and `data/attachments` before writing: never point `--out` at a folder
that holds anything else. It runs with `-E -s` rather than `-I` because it imports `kestrel/` from its own folder.

CI (Linux, from `foundry/supplier-inbox`):

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements.lock
.venv/bin/python -I tools/dataset/check.py --data data
```

## Control node (fops)

`fops` ("Foundry ops") is the single entry point for everything this showcase builds or calls in Microsoft Foundry.
Run it from this folder with the venv's Python (`.venv\Scripts\python.exe -m fops <command>`). Project specifics live
in `fops.toml`; `fops/` itself is generic, so later showcases reuse it with their own `fops.toml`.

| Command | Network | What it does |
|---|---|---|
| `doctor` | free GETs only | Env names and shapes (never values), the isolated Azure CLI profile, an Entra token for the tenant, the project's deployments, CU default mapping, custom analyzers. Never signs in or switches accounts |
| `cu-defaults [--go DIGEST]` | free GET; one free PATCH with `--go` | Content Understanding default model mapping: current vs `[content_understanding.expected_defaults]` in `fops.toml`, digest; `--go` sends the differing keys (merge patch) and logs it in the ledger |
| `plan [stage ...] [--only ids] [--json]` | none | Per stage: every planned paid or write call, model or analyzer, pages, estimated and worst-case USD, what is already cached (zero calls), and the digest |
| `triage [--only ids] [--go DIGEST] [--cap USD]` | paid only with `--go` | Stage 1. Without `--go` a dry run that prints the plan |
| `read-docs [--only ids] [--go DIGEST] [--cap USD]` | paid only with `--go` | Stage 2. Refused until triage is cached for the emails it reads |
| `run <stage>` | as above | The same for any stage named in `fops.toml` |
| `checks [--strict]` | none | Scores the cache against `data/golden.jsonl`: per-field precision / recall and the M3 gates |
| `cache stats` | none | Current / stale items per stage; ledger totals |
| `infra plan\|apply` | none | Not built yet |

Guards, in order: a paid run needs `--go <digest>` where the digest is the one the plan printed for exactly those
calls; a plan that depends on uncached input is never final; the plan's worst case must fit the per-run cap
(`[spend] cap_usd_per_run`, default USD 1.00, `--cap` per run); the client refuses any paid or write call that didn't
come through that gate; each call is checked against the cap before it starts; every paid or write call is appended to
`cache/ledger.jsonl` (time, run, stage, item, operation, target, cache key, status, usage, cost; no content, no ids).
Results are cached per item under `cache/<stage>/`, keyed by a hash of input, prompt or analyzer definition, model and
API version: a second run makes zero paid calls. Prices in `fops/prices.toml` are unverified estimates until checked
on the Azure price page.

**Auth.** Entra only, no keys. `fops` uses `AzureCliCredential` pinned to `FOUNDRY_TENANT_ID` only (`az` refuses
tenant and subscription together; `doctor` checks `FOUNDRY_SUBSCRIPTION_ID` against the profile), from its own Azure CLI profile: it sets `AZURE_CONFIG_DIR` to `%USERPROFILE%\.azure-foundry`
(`[azure] config_dir` in `fops.toml`, or `FOPS_AZURE_CONFIG_DIR`) for itself and every `az` it starts, so the default
`~\.azure` profile (another work account) is never used. One-time sign-in, by the owner:

```powershell
$env:AZURE_CONFIG_DIR="$HOME\.azure-foundry"; az login --tenant <tenant>
```

**Env names** (values in `foundry/supplier-inbox/.env.local`, filled by the owner; `fops` loads it and never prints a
value): `FOUNDRY_PROJECT_ENDPOINT`, `FOUNDRY_RESOURCE_ENDPOINT`, `FOUNDRY_TENANT_ID`, `FOUNDRY_SUBSCRIPTION_ID`;
optional `MODEL_TRIAGE`, `MODEL_REASON`, `MODEL_EMBED`, `MODEL_JUDGE` (deployment names, defaults in `fops.toml`) and
`FOPS_AZURE_CONFIG_DIR`.

```powershell
.venv\Scripts\python.exe -m fops doctor
.venv\Scripts\python.exe -m fops plan
.venv\Scripts\python.exe -m fops triage                     # dry run, prints the digest
.venv\Scripts\python.exe -m fops triage --go <digest>       # only after the owner's yes
.venv\Scripts\python.exe -m fops read-docs                  # then the same for stage 2
.venv\Scripts\python.exe -m fops checks
.venv\Scripts\python.exe -m pytest                          # offline tests, fakes only
```

## Status

| Milestone | State |
|---|---|
| 1. Dataset | **Done 2026-12-01.** 30 emails, 17 PDFs, golden files; `check.py` 126/126; two regenerations byte-identical to each other and to `data/` (Windows, pinned lock). See NOTES.md for what changed against the bundle's bytes |
| 2. Foundry setup | **Waiting on the owner's portal steps** → [`docs/m2-setup.md`](docs/m2-setup.md) (budget alert done 12-01, USD 15) |
| 3. Triage + document reading | **Code done 2026-12-01, not run.** `fops` control node, both stages, cache, ledger, checks; 86 offline tests pass. First paid run waits for `.env.local`, the owner's sign-in to the isolated profile, a clean `doctor`, and the owner's yes on the printed plan |
| 4–8 | Not started |

## Owner decisions (2026-12-01)

- **Code here** (`foundry/supplier-inbox/`); **records** in Supabase schema `supplier_inbox_demo` with loader / reader
  roles like the other reports (milestone 4).
- **Models, gpt-5.4 family:** triage `gpt-5.4-nano` (fallback `gpt-5.4-mini` if under 28/30), document reading, agent
  and judge `gpt-5.4-mini`, scoreboard comparison `gpt-5.4`, embeddings `text-embedding-3-large`. _12-03:_ `gpt-4.1`
  (Standard, 10K TPM) is deployed for `prebuilt-invoice` (CU alias `prebuilt-analyzer-completion`; that analyzer takes no
  mini / nano) and is the scoreboard comparison until gpt-5.4 quota arrives; it retires 2027-04-14, swap to `gpt-5.4` then.
- **Its own Foundry project** on the existing Foundry resource; the owner creates it.
- **Milestone 2 resources** as listed in the review (§ 7.4): the project, 4 deployments at low TPM, the Content
  Understanding default mapping, App Insights, the guardrail, a build identity. **Budget cap USD 15 for now.** An Azure
  budget only sends alerts; it does not stop spend. Low TPM quotas and the stop-before-spending rule are the real limits.
- **Public page is replay-only:** recorded runs and answers, no live runs and no live questions for visitors, so no
  Azure credential goes into Vercel. The page will carry the owner's recorded video walkthrough and a "Request demo"
  button (both later).
- **No CLAUDE.md Stack amendment for the MVP.** Docs hold credential *names* and non-secret ids only, never secret values.
- Usage limits in memory per instance; no bot check; the public MCP server is phase 2.
- The 17 sample PDFs go to `public/samples/supplier-inbox/` at the site milestone (7), not before.
