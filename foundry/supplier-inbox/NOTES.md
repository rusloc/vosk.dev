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
