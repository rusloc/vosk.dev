---
name: conventions
description: What the vosk.dev code does on purpose (per-report folders, vendored copies, shared report plumbing, lazy wrappers, URL state, analytics) plus the stack snapshot; do not raise these as findings
metadata:
  type: project
---

> From codebase-reviewer's `stack-and-conventions.md` (retired 2026-12-04), merged 2026-12-06. Lines that only restated
> CLAUDE.md were dropped (single app, content.ts / work.ts seams, Session pooler 5432, `.env*`, `/lp/*` layout, freight
> and cash flow data homes). Accepted duplication and parked files went to `waivers.md`.

<!-- next-id: CONV-007 -->

# Conventions (CONV-NNN)

## Stack snapshot (reference, not an entry; checked against package.json / tsconfig 2026-12-06)

- Next.js **16.4.6** (was 16.2.10 until b97aa37), React 19.2.4, TypeScript 5 strict + `noUncheckedIndexedAccess`, `incremental: true`.
- Build: Turbopack (`.next/turbopack`, hashed chunk names, no module paths in production chunks). `revalidate` ISR on `/work/[slug]` for Cube.
- Tailwind 4, ESLint 9 (next core-web-vitals + typescript + prettier), Vitest 4 (`pnpm test`), Zod 4 classic API (not `zod/mini`), hyparquet 1.31.5, postgres 3.4.9.
- Path alias `@/*` -> `src/*`. Route handlers: `/api/<report>/[...path]` and `/api/chat/<report>` on the shared `chatRoute` factory (`src/lib/chat/route.ts`).

### CONV-001 · One folder pair per JS report · 2026-11-18

**Pattern:** each JS report = `lib/<report>/` (framework-free engine) + `components/<report>/` (own design system, own CSS). Reports arrived as standalone apps and are owned here since. CSS is either a global file scoped under a root class (`trucks.css`, `marketing.css`, `exec.css`, `cashflow.css`) or CSS Modules (P&L, Mirelo): both accepted.
**Where seen:** mirelo, marketing, pnl, trucks, nordmark, cashflow, freight.
**Why it works:** each report stays liftable; a cross-report import is the smell (grep `@/lib/<other report>/` each run, see hot-spots.md).
**Hits:** 7 · **Tags:** layout, reports, css · **Confidence:** high
**Last-verified:** 2026-11-26
**Status:** active

### CONV-002 · Vendored, copied not linked · 2026-11-18

**Pattern:** ADR-0013 (h): every report's `parquet-columns.ts` is its own copy (5 on 12-06: cashflow, marketing, mirelo, nordmark, trucks), Tremor lives in `components/tremor/` (`any` lives there), `chart-scale.ts` copied, Mirelo `glass.tsx` a deliberate fork of the P&L one (9 lines differ). Each report keeps its own `ArtifactSource` interface typed after its copy.
**Where seen:** paths above.
**Why it works:** upstream packs stay diffable; the cost is that a fix lands N times (PERF-003 had to touch 4 copies).
**Hits:** 4 · **Tags:** vendored, duplication · **Confidence:** high
**Last-verified:** 2026-12-06 (parquet-columns count)
**Related:** PERF-003
**Status:** active

### CONV-003 · Shared report plumbing, thin per-report seams · 2026-11-18

**Pattern:** since the 11-18 cleanup: `src/lib/report-data/` (route, reader, rate-limit, artifacts, columns, once; `columns.ts` client-safe, `reader.ts` server-only), `scripts/lib/load-report.ts`, `components/report-*.tsx` (report-board, report-dialog, report-search), `components/use-modal.ts`, `report-load.ts`, `chat/report-chat.tsx`, `lib/chat/`. Per-report route + `server.ts` are 14-18 lines each. Mirelo and P&L keep their own artifacts.ts and loaders; P&L its own load effect (entity switch). A per-report `server.ts` closes its pool when no read is in flight (Vercel freeze vs the role's connection limit, 11-06): deliberate, not a perf finding.
**Where seen:** every `/api/<report>/[...path]` route.
**Why it works:** a new report adds a route, server.ts, artifacts.ts and a load script that call the shared code.
**Hits:** 6 · **Tags:** report-data, route-handler, postgres · **Confidence:** high
**Last-verified:** 2026-11-25
**Related:** CAND-005 (a live report needs its own short-cache route)
**Status:** active

### CONV-004 · Branch-only heavy client components behind a client `next/dynamic` wrapper · 2026-11-18

**Pattern:** `sales-dashboard-lazy.tsx`, `js-report-lazy.tsx` (later the chat panel and Superset embed, b97aa37; the supplier inbox replay, CAND-010).
**Why it works:** measured 09-27: a server page ships every client component it imports statically.
**Hits:** 3 · **Tags:** bundle, dynamic-import · **Confidence:** high
**Last-verified:** 2026-11-25
**Related:** CAND-010
**Status:** active

### CONV-005 · Report URL state inside the pop-up · 2026-11-25

**Pattern:** Mirelo, Nordmark, P&L use `components/report-search.ts` (`useReportSearch`: state in React, the page URL keeps utm_*); Marketing keeps local state; Trucks writes the address bar with `replaceState` (the divergent one). Cash flow did too on 11-26 (X2) and looks moved to the report-search way by 12-06.
**Why it matters:** writing the page URL strips utm_* / gclid and leaves keys after close.
**Hits:** 5 · **Tags:** url-state, analytics · **Confidence:** high
**Last-verified:** 2026-11-26
**Status:** active

### CONV-006 · Analytics calls · 2026-11-18

**Pattern:** clicks via `data-ga` attributes from `ga()` in `lib/analytics.ts`; non-click events via `trackEvent()` (gtag `arguments` push) in `components/analytics.tsx`. A plain `{event}` dataLayer push is ignored by the container.
**Hits:** 2 · **Tags:** analytics, gtm · **Confidence:** medium
**Last-verified:** 2026-11-18
**Status:** active
