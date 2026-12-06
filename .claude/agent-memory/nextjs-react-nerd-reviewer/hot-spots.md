---
name: hot-spots
description: Files that came up repeatedly in vosk.dev reviews (showcase page, chat-tools, report apps, client env imports) so the next run reads them first
metadata:
  type: project
---

> From codebase-reviewer (retired 2026-12-04), merged 2026-12-06. Codebase-audit file named in nerd's agent file.
> Not the same as perf-hotspots.md (PERF entries: measured bundle/RSC defects). This file lists files to read first.

- `src/app/[locale]/work/[slug]/page.tsx` (480 lines at 11-19, 501 at 11-25, 842 on 12-06, growing each feature): every report button, data chat, JSON-LD; its static client imports set the JS of all 11 showcase pages. Raised 11-18 (L2) and 11-19 (S3, B4).
- `src/lib/<report>/chat-tools.ts` (324-845-line factories): B1 both runs.
- `src/components/<report>/*-app.tsx` and `pnl/shell.tsx`: Board components 300-500 lines; load + chat now shared (`report-load.ts`, `chat/report-chat.tsx`).
- Client modules importing config: `superset-embed.tsx` -> `lib/env.ts` (11-19, S3 fixed b97aa37); nav -> site.ts was S1 (fixed 11-18). Grep every run (SEC-001).
- Per-report plumbing is now thin (11-18 cleanup): routes and server.ts are 14-18 lines each over `src/lib/report-data/`; a new report adds a route, server.ts, artifacts.ts and a load script that call it.
- `src/lib/structured-data.ts`, `src/lib/metadata.ts`, `src/lib/i18n/en.ts`: the SEO pass edits these.
- `src/components/freight/freight-app.tsx` + `public/data/freight/` (11-24): 889-line client file; 14.7 MB of Parquet read per open with no-store. Re-measure bytes each run (scratch script reading Parquet metadata).
- `src/lib/report-data/columns.ts` `artifactSources`: its codec dragged hyparquet into client popups (S5, fixed 11-27 per PERF-003; nordmark's `parquet-columns.ts` still imports it at top level, checked 12-06).

- `src/components/cashflow/` + `src/lib/cashflow/` (11-26; live 12-01): Board 445 lines, views.tsx heat grid (913 lines on 12-06); URL write-back and the trucks parquet-columns import look gone (12-06, see open-findings X2, L6). Spec: `C:/__PBI/PNL/.sync/acme cash flow/js-spec/` (read-only, owner named it).
- Cross-report imports: grep `@/lib/<other report>/` inside each report folder every run (cashflow -> trucks found 11-26).

Related: [[open-findings]], PERF-003
