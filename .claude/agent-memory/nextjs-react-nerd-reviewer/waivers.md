---
name: waivers
description: Findings the owner waived or deferred, and duplication or "dead" files judged acceptable on purpose, with date and reason; do not re-raise
metadata:
  type: project
---

> From codebase-reviewer (retired 2026-12-04): its MEMORY.md Waivers section, the "Judged acceptable" lines of
> open-findings.md and stack-and-conventions.md, and its parked-files note. Merged 2026-12-06.

## Waived by the owner

- 2026-11-18, owner's session: `src/lib/marketing/engine/tokens.ts` kept as the vendored pack's token table (no importer). Do not raise. (Exists, 12-06.)
- 2026-11-24, owner: the freight report's Parquet ships in the build (`public/data/freight/`, read in the browser with hyparquet; no route, no chat). The location is decided; download size, encoding and column set are not, so S4 stays open.
- Parked on purpose, not dead code: the ASCII portrait (`components/ascii-portrait.tsx`, `lib/ascii-portrait-art.ts`, restore note in the contact page) and `lib/i18n/ru.ts` (not in `dictionaries`, English placeholders for new keys; only a test imports it). All three exist, 12-06.

## Deferred, not waived

- Owner's session 11-18: L3 (13 docs cite the paths), B1, B2, B3 (fix next time those files change). Still report them as open (`open-findings.md`).

## Judged acceptable by the reviewer (11-19, 11-25)

- chat-tools / chat-metrics similarity across reports: shared plumbing is in `lib/chat/tools.ts`; formatValue / formatDelta and catalogue prompt lines differ per report units.
- The thin `/api/<report>/[...path]` routes + `server.ts` (14-18 lines each over `report-data`, CONV-003).
- Month-name tables and `MONTHS` constants across separate report engines (9 copies incl. freight, 11-25).
- The vendored copies of CONV-002: `parquet-columns` per report, Tremor bar / combo chart overlap, mirelo / pnl `glass` and `chart-scale`.
- Long metric catalogues (declarative tables of 43-60 definitions).

Related: [[open-findings]], [[conventions]]
