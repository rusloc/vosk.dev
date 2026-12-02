# Deviations from SPEC.md

Spec rule 11: everything built differently from `docs/SPEC.md`, with the reason. The review
(`.log/report/2026-12-01-supplier-inbox-review.md`) holds the full conflict table; this file lists what was built.

## Milestone 1 (2026-12-01)

- **Layout.** The spec's repository root is `foundry/supplier-inbox/` in the vosk.dev repo (owner, 12-01). The spec's
  `site/` maps to `src/` of the existing Next.js app (review § 9).
- **Pinned dependencies.** The bundle's `requirements.txt` had `>=` ranges. Pinned exactly, with hashes in
  `requirements.lock`: reportlab 5.1.3, charset-normalizer 3.5.3, pillow 13.0.0, numpy 2.5.5, pymupdf 1.28.2.
  pymupdf is held below 2.0 because 2.x makes onnxruntime, pymupdf4llm, pymupdf-layout, networkx, psutil, pyyaml and
  tabulate hard requirements; 1.28.2 has none and produced output byte-identical to 2.2.
- **Generator: one change.** `generate.py` `write_json` / `write_jsonl` now pass `newline="\n"`. Without it, Python on
  Windows writes CRLF, so 37 JSON / JSONL files changed on every Windows run. Content is unchanged; the generator is
  otherwise as delivered.
- **`data/` is this toolchain's output, not the bundle's bytes.** Regenerating on Windows (Python 3.12.10, zlib 1.3.1)
  gave different bytes for the 17 PDFs and the 17 `.eml` files that carry them. A content comparison found the same PDF
  objects, the same decoded page streams and the same JPEG bytes for the scans: only the Flate compression differs. The
  bundle was compressed by a different zlib build (its deflate output matches no stock zlib level). Following the spec
  ("run its generator ... and commit the output"), `data/` was regenerated with the pinned lock; `check.py` passes
  126/126 on it, and two further runs are byte-identical to it. A machine with a different zlib (e.g. zlib-ng) may again
  produce different PDF bytes with the same content; CI should compare content, not only bytes, if that happens.

## Milestone 3 (2026-12-01, code only; no paid call made)

- **Control node `fops` in front of `pipeline/`.** One CLI (`python -m fops`) for every Foundry call, project config in
  `fops.toml`. The spec's Makefile targets are not built; `fops` commands replace them (owner on Windows).
- **SDKs.** azure-ai-projects 2.11.0 (`AIProjectClient.get_openai_client()`, endpoint `{project}/openai/v1`, scope
  `https://ai.azure.com/.default`; `deployments.list()` = `GET {project}/deployments?api-version=v1`), openai 3.61.0
  (Responses with `text.format` json_schema strict), azure-ai-contentunderstanding 1.1.0 (GA, API `2025-11-01`, scope
  `https://cognitiveservices.azure.com/.default`). Sources: learn.microsoft.com/azure/foundry/how-to/develop/sdk-overview
  (updated 2026-10-19), …/foundry/openai/how-to/structured-outputs (2026-08-24), …/foundry/openai/how-to/reasoning
  (2026-11-25), REST reference Content Analyzers 2025-11-01, …/content-understanding/concepts/analyzer-reference
  (2026-10-19), …/pricing-explainer (2026-11-10).
- **Auth: `AzureCliCredential`, not `DefaultAzureCredential`.** DefaultAzureCredential raises on `tenant_id` and its CLI
  step uses the CLI's default account; fops pins tenant and subscription and runs `az` from its own profile
  (`AZURE_CONFIG_DIR` = `%USERPROFILE%\.azure-foundry`). CI (M6) will need an OIDC branch.
- **Models (review decision, not SPEC's gpt-4.1):** triage `gpt-5.4-nano`, reasoning effort `low`
  (`minimal` is GPT-5 only), `max_output_tokens` 1200, `store: false`. CU completion model `gpt-5.4-mini`.
- **Triage contract.** The model returns type, intent, urgency, language, all six reference keys (nullable) and two
  booleans; code sets supplier, `lookalike_domain` and `unknown_sender`. `unknown_sender` is set only for non-noise
  mail from an unknown domain (golden never has it on the three noise emails from unknown senders). Noise keeps no
  references (em-018 names PO-7752 in its subject; golden has none).
- **Document routing follows SPEC (by the email's triage type), which differs from golden for D17:** em-028 is a
  credit_note email, so its dispute letter D17 goes to `prebuilt-invoice`, while golden lists `prebuilt-layout`. Checks
  report the difference and still test D17's `must_contain` strings against the markdown.
- **Extra fields.** `kestrel-quote` also extracts `subtotal` and `tax`, `kestrel-contract` also `number` (golden has
  them). `prebuilt-invoice` (GA schema) has no IBAN field: the IBAN is read from the markdown in code (confidence null,
  page from the markdown span). Golden-only fields `quote_ref`, `invoice_ref` and price-list header fields are not
  scored in M3.
- **Line items and price-list rows are plain values** (line items carry the lowest cell confidence and the page), not
  `{value, confidence, page, region}` per cell; header fields follow the contract.
- **Analyzer creation is gated like a paid call** (`--go`), cost 0: Learn names no charge for it, unverified.
- **Prices unverified:** gpt-5.4-nano $0.20 / $1.25, gpt-5.4-mini $0.75 / $4.50 per 1M tokens (Foundry blog
  2026-03-17, Global Standard); CU $5 per 1,000 pages (Learn's East US illustration, used for every page meter) +
  contextualization $1 per 1M tokens; field tokens ~5,200 in / 180 out per page (Learn's invoice example). The Azure
  price page showed "$-" for these rows on 2026-12-01.
- **No `.env.example`.** The agent may not open `.env*` files and the repo ignores them; the env names are in README.
