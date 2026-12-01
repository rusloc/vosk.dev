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
```

Later milestones add `pipeline/`, `agent/`, `evals/`, `cache/`, `db/`, `infra/` here, and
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

## Status

| Milestone | State |
|---|---|
| 1. Dataset | **Done 2026-12-01.** 30 emails, 17 PDFs, golden files; `check.py` 126/126; two regenerations byte-identical to each other and to `data/` (Windows, pinned lock). See NOTES.md for what changed against the bundle's bytes |
| 2. Foundry setup | **Waiting on the owner's portal steps** → [`docs/m2-setup.md`](docs/m2-setup.md) (budget alert done 12-01, USD 15) |
| 3–8 | Not started |

## Owner decisions (2026-12-01)

- **Code here** (`foundry/supplier-inbox/`); **records** in Supabase schema `supplier_inbox_demo` with loader / reader
  roles like the other reports (milestone 4).
- **Models, gpt-5.4 family:** triage `gpt-5.4-nano` (fallback `gpt-5.4-mini` if under 28/30), document reading, agent
  and judge `gpt-5.4-mini`, scoreboard comparison `gpt-5.4`, embeddings `text-embedding-3-large`. Not gpt-4.1 (retires
  2027-04-14).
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
