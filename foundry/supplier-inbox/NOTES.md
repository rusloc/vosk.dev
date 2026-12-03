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

## 2026-12-03 (step 1b, free operations only; no paid call)

- **Triage on `gpt-5.4-mini`, temporarily** (`fops.toml` `[models] triage`, owner 12-03): only `gpt-5.4-mini` (Data Zone
  Standard) and `text-embedding-3-large` (Standard) are deployed; Global Standard quota is 0, so `gpt-5.4-nano` and
  `gpt-5.4` wait on a quota request. Back to nano when it arrives.
- **doctor:** all checks ok (env, isolated profile, tokens, both deployments, no forbidden SKU) except **CU defaults:
  `DefaultsNotSet`** (never PATCHed). Custom analyzers not created yet (expected before `read-docs --go`).
- **Blocker found for read-docs:** live `GET analyzers/prebuilt-invoice` lists completion models gpt-4.1, gpt-5, 5.1,
  5.2, 5.4, 5.5, 5.6-*, 6-*, 6.1-sol, **no mini or nano**. 11 of 17 documents route to `prebuilt-invoice` (invoice and
  credit_note emails), so its alias `prebuilt-analyzer-completion` needs a full-size deployment (e.g. `gpt-5.4`) before
  those can run. `prebuilt-document` (base of `kestrel-quote` / `kestrel-contract`) and `prebuilt-layout` accept
  `gpt-5.4-mini`. The plan prices prebuilt-invoice on gpt-5.4-mini tokens, so its estimate is low for those 11 items.
- **plan:** triage 30 calls est 0.1083 / max 0.2130 USD, digest `df03d1e0fc`; read-docs not final until triage is cached.
  Rates in `fops/prices.toml` are Global Standard; Data Zone Standard is billed at its own (unverified) rate.
- **2026-12-03, later:** `gpt-4.1` (Standard, 10K TPM) deployed for `prebuilt-invoice`; CU defaults set with the new
  `fops cu-defaults` (free PATCH, 6 keys incl. `prebuilt-analyzer-completion` -> `gpt-4.1`), doctor all green. Throttled
  calls (429 / rate-limited CU operation) now retry with backoff. read-docs now resolves each analyzer's completion
  deployment through the CU defaults in `fops.toml` (prebuilt via `prebuilt_completion_alias`, custom via
  `completion_model`) for both the price and the cache key, so `prebuilt-invoice` is priced on gpt-4.1 (plan est 0.2677 /
  max 0.4143 USD) and a later gpt-4.1 -> gpt-5.4 remap re-reads only the invoice documents.
- **2026-12-03, first paid call (owner's "go test"):** `triage --go e081834bc5 --only em-014,em-019` on gpt-5.4-mini
  (Data Zone Standard): 2 calls, 0.0027 USD counted (plan est 0.0073, max 0.0143; actual ~37 % of the estimate), 1,146 /
  1,217 in, 105 / 108 out tokens, 4.2 s / 1.2 s, no throttling. Both match golden on type, intent, urgency, supplier,
  language and risk flags (em-019: bank_detail_change, lookalike_domain, embedded_instruction); em-014 misses golden's
  `quote: Q-118`, which is only in the PDF, not in the email triage reads. Full set now 28 calls, digest `1203d2e7b2`, est
  0.1010 / max 0.1987 USD.
- **2026-12-03, full triage (owner's "triage foundry case"):** doctor green (only the 2 expected custom-analyzer
  warnings); `triage --go 1203d2e7b2`, run `20261203T120905Z-c98d`: 28 calls + 2 cached, **0.0371 USD counted** (est
  0.1010, max 0.1987; ~37 %), 32,331 in / 2,846 out tokens, 1.0-4.0 s per call, all `ok`, no throttling. `checks`: type
  28/30, intent 28/30, urgency 29/30, supplier, language, risk_flags 30/30, references 27/30; triage gates all PASS.
  Model errors: em-021 (missed-delivery reply asking for a window) delivery_notice/notify_delay/high, golden
  follow_up/ask_question/normal; em-026 (payment-date chase on INV-2041) invoice/request_payment, golden
  follow_up/ask_question. Scoring issues, references only in the PDF, not the email triage reads: em-014 quote Q-118,
  em-017 po PO-7708, em-028 invoice INV-5498. read-docs plan now final: digest `6a877b174d`, 17 calls (+2 analyzer
  creates at 0), 21 pages, est 0.2677 / max 0.4143 USD; not run.
