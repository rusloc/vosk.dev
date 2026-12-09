# Nerd — Memory Index

## Hot findings (last 30 days)

- 2026-12-07 · CAND-012: node chain nodes = backdrop bar centres (12.5vh pitch in CSS, measured px after hydration, 0.01 px); chain is 50vh+60 tall; open row anchored on its node. Changing bar height/gap in `home-backdrop.module.css` means changing `--pitch` too.
- 2026-12-06 · CAND-011: home hero text column 580 from 1128 px layout (chart steps 52 px past the nav's right edge; left keeps the logo's edge); text sizes = max(today, k·cqi); 513 px at a 1024 window.
- 2026-12-06 · Spare height (one-screen pages): home hero 6.3 px at 1280×720, 11 px at 360×740 (after phones-only `py-3` + 32 px button gap; the 9-row lede had scrolled 22 px there); 375×667 overflows (not a required size; owner asked 12-06, unanswered). Showcase: none at 1366×768 (CAND-007). Before adding a word to either, re-measure every required size (daily-2026-12-06 #4-5; dreamer P-010).
- 2026-12-07 · Glued Tailwind classes, three times (11-26, 11-27: prettier trims a fragment's leading space, O-0020; 12-06: an exact-replace edit ending on a space, O-0028). tsc, eslint and `next build` all stay green; only `prettier --check <file>` catches it. Run it on every file whose className you edited (dreamer P-006).
- 2026-12-04 · CAND-010: pop-up data as a prop bloats every page view; validate at build, hand the page a stamp, let the lazy chunk import the JSON (supplier inbox replay).
- 2026-12-03, 12-04 (second hit, promote to conventions on the next pass) · `pricing-drift.test.ts` scans code comments too: a typed dollar figure in a comment fails `pnpm test`. Write "the price from pricing.ts", never "$1,200". (Merged by dreamer 12-06 from CAND-008 and CAND-010.)
- 2026-12-03 · CAND-008: a public Google Sheet as a report source: `force-dynamic` kills `next.revalidate`; gviz answers the first tab for a wrong tab name (check the header).

- 2026-12-03 · CAND-007: the showcase page has no spare height at 1366×768 (a 30px heading broke it): new left-column items go beside, not above; default-worker `pnpm test` times out 3 heavy suites here, `--maxWorkers=4` passes.
- 2026-12-03 · CAND-006: every showcase launcher = a box with a mouse-only image button and real pill buttons (a `Pill[]` list); an automation entry opts into size pricing with `priceBySize` and into the page icon line with `test.flow`.
- 2026-12-03 · CAND-005: live report data needs its own short-cache route (`artifactRoute` keeps a day); an n8n showcase with a web report is `automation` + `report?: JsReport`.
- 2026-11-27 · CAND-004: local check of the live chat needs its six env vars at build time; the consent card needs a stand-in element (no GTM id locally).
- 2026-11-27 · PERF-003: a vendored `parquet-columns.ts` with a top-level hyparquet import puts 18 kB gz in every API-reading report popup; import it inside `readRows`. Nordmark's copy still has it (held work).
- 2026-11-25 · S4 P0 (open-findings.md): the freight pop-up reads 14.7 MB of Parquet with `cache: "no-store"` on every open (still there 12-06); B1, B2 P1 deferred by the owner, not waived.
- 2026-11-16 · CAND-002: an optional build input (a JSON that may not exist yet) is a template-literal `import()`, not a literal one and not an `fs` check.
- 2026-11-16 · CAND-003: chat tools may be async and take a request context (`chatRoute({ context })`); first user is `lib/ceo-digest/`.
- 2026-10-20 · AP-001: the blurred title bar (0.6em overhang + 7.5px blur) gets clipped by any `overflow-hidden` within ~45px (carousel slide on /services) — give it room inside the clip, never drop the clip.
- 2026-10-20 · CAND-001: Tailwind v4 utilities are layered, CSS modules are not — a utility can't override `title-bar.module.css`; inline `style` or a module modifier.
- 2026-09-21 · PG-004: `cache: "no-store"` on a fetch flips an ISR page (`revalidate = N`) to fully dynamic `ƒ`. Omit the `cache` option instead. Reproduced on 16.2.10.
- 2026-09-21 · SEC-001: `lib/env.ts` is client-bundled — a server secret declared there leaks its NAME (not value). Convention is secrets live in their `server-only` module; `CUBE_*` deviates by instruction.

## Older, still active (see topic files)

- PG-001 · PG-002 · PG-003 — `[locale]` not-found boundary: unreachable, SSG-tainting, `globalNotFound` flag.
- PERF-001 · PERF-002 — RSC payload bloat: whole `Dictionary` prop to `nav.tsx`; segment `not-found.tsx` serialized everywhere.

## Topic files

- [Anti-patterns](anti-patterns.md) — 1 entry · stalest 2026-10-20 · AP-NNN
- [Platform gotchas](platform-gotchas.md) — 4 entries · stalest 2026-08-01 · PG-NNN
- [Perf hotspots](perf-hotspots.md) — 3 entries · stalest 2026-08-01 · PERF-NNN
- [Security findings](security-findings.md) — 1 entry · stalest 2026-09-21 · SEC-NNN
- [Conventions](conventions.md) — 6 entries + stack snapshot (Next 16.4.6) · stalest 2026-11-18 · CONV-NNN
- [Candidates](candidates.md) — 12 awaiting second hit · CAND-NNN

Codebase audit (from codebase-reviewer, merged 2026-12-06):

- [Baseline](baseline.md) — scan numbers per run; last full HEAD scan 11-25 (393 files / 70,883 lines, dup 2.3 %, tsc 11.9 s), cashflow diff 11-26
- [Open findings](open-findings.md) — S4 P0; B1, B2, X1 P1; P2s; S3, D9, S5, S6, S7 fixed; 12-06 spot-check: L6, X2, X3, L8 look fixed
- [Waivers](waivers.md) — owner waivers (marketing tokens.ts, freight Parquet location, parked files), deferred L3/B1-B3, accepted duplication
- [Hot spots](hot-spots.md) — files to read first: showcase page (842 lines), chat-tools factories, report apps, freight, cashflow, client env imports
- [Tools here](tools-here.md) — HEAD export via `git archive` + tar, scan.mjs on a tsconfig root, tsc timing, chunk / pop-up / Parquet sizing scripts

## Open questions

- 2026-12-03: `src/lib/office-cost/queries.ts`: `office_cost_demo` was loaded and the page went live on 12-03, then hidden at 23:32 until the Sheets env is set (daily-2026-12-03; corrected by dreamer 12-06, the line said "not loaded"). Whether the casts and the 15 s `registry` timeout held on that live read is not recorded (unverified): check on the next office-cost task.
- 2026-08-01: `experimental.globalNotFound` is still experimental (since v15.4.0). Re-check on each Next minor whether the flag or its behavior changes.
- 2026-09-21: `src/lib/cube.ts` parser + casts are written from Cube docs, never run against the live `/cubesql` endpoint. First live call decides: exact `column_type` strings, timestamp format, whether a sleeping deployment answers 5xx or a 200 `{"error":"Continue wait"}` (the latter is NOT retried today).
- 2026-09-21: Should `CUBE_API_URL` / `CUBE_API_SECRET` move out of `env.ts` into `lib/cube.ts` per SEC-001? Deferred to owner.
- 2026-10-20: The site is English-only (`locales = ["en"]`, `/ru/*` 308s to `/`) — any "check ru" ask is moot until the locale returns.
