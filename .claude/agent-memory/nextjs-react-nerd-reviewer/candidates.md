---
name: candidates
description: Single-sighting observations awaiting a second hit (CAND-NNN), each with an expiry
metadata:
  type: project
---

<!-- next-id: CAND-008 -->

# Candidates (CAND-NNN)

### CAND-001 · Tailwind v4 utility cannot override a CSS-module rule · 2026-10-20

**Symptom:** A `bg-*` / `inset-*` utility placed next to `styles.titleBar` has no effect.
**Cause:** Tailwind v4 emits utilities inside `@layer utilities`; CSS modules are
unlayered. Per CSS Cascade Layers, unlayered author styles beat every layered one
regardless of specificity or source order.
**Fix:** Override with an inline `style` (as `service-card.tsx` does for the feature
gradient) or add a modifier class to the module. Never `!important`.
**Seen:** `src/app/[locale]/services/service-card.tsx` (1755dfd;
`.log/daily/daily-2026-10-05.md` Finding 4).
**Confidence:** high by spec; low as a repo pattern — one site so far.
**Expires:** 2027-01-18
**Related:** AP-001
**Status:** candidate

### CAND-002 · optional build input via pattern import · 2026-11-16

**Symptom:** A showcase must ship before a data file exists (`data/n8n/<flow>.json`); a literal `import("…json")` fails the build.
**Cause:** A literal specifier is resolved at build; a template specifier becomes a bundler context over the files present.
**Fix:** `import(\`../../data/n8n/${flow}.json\`)` in `src/lib/n8n-flows.ts` (`loadN8nFlow` / `hasN8nFlow`): a missing file is a rejected promise at run time, each JSON still its own lazy chunk (checked in the Turbopack output, Next 16.2.10). No `fs` check: an ISR regeneration on Vercel has no untraced files.
**Seen:** `src/lib/n8n-flows.ts`, `src/app/[locale]/work/[slug]/page.tsx` (uncommitted 11-16).
**Confidence:** medium: build-verified locally with the file missing; not yet on a Vercel deploy.
**Expires:** 2027-02-14
**Status:** candidate

### CAND-003 · chat tools that do I/O · 2026-11-16

**Symptom:** A chat with no report (Tidewell data chat) needs async tools and per-request context.
**Cause:** `ChatToolset.run` was sync and its ctx was a report state.
**Fix:** `run` may return a promise (`runChat` awaits calls in order); `chatRoute({ context })` builds ctx from `{ ip, questions }`. Server secrets stay out of `lib/env.ts` (SEC-001): `lib/ceo-digest/config.ts`.
**Seen:** `src/lib/chat/{tools,run-chat,route}.ts`, `src/lib/ceo-digest/` (uncommitted 11-16).
**Confidence:** medium: one consumer.
**Expires:** 2027-02-14
**Related:** SEC-001
**Status:** candidate

### CAND-004 · checking the live chat against the consent card locally · 2026-11-27

**Symptom:** A local build shows no consent card (no GTM id), and no live chat unless its six env vars (the five plus `CHAT_IP_HASH_SALT`) are in process env at BUILD time: the layout is static.
**Cause:** `Analytics` returns null without `gtmId`; `isLiveChatConfigured()` is read when the layout prerenders.
**Fix:** Build and start with mock live chat values in process env; for the card, append a stand-in `div[role=dialog][aria-label="Cookie consent"]` with the card's classes to `body` (the widget finds it by that selector, `useConsentPending` is true on a clean localStorage).
**Seen:** `src/components/livechat/live-chat.tsx` (launcher moved bottom-left 11-27; it lifts above the card only where their boxes meet).
**Confidence:** medium: one session.
**Expires:** 2027-02-25
**Status:** candidate

### CAND-005 · live report data behind the shared artifact route · 2026-12-03

**Symptom:** A report whose rows change at run time (Office cost: a visitor's emailed count) would show day-old data.
**Cause:** `lib/report-data/route.ts` `artifactRoute` fixes `s-maxage=86400`: right for frozen snapshots only.
**Fix:** Own GET in `src/app/api/office-cost/[...path]/route.ts` (30 s CDN cache) on `createReader` + `rateLimiter`; a `cacheControl` option on `artifactRoute` would remove the copy. Reader has no `fn_*` grants: tables and `registry` only, `submissions` by named columns (no `sender`).
**Seen:** `src/app/api/office-cost/[...path]/route.ts`, `src/lib/office-cost/queries.ts` (uncommitted 12-03).
**Confidence:** medium: built against the SQL files, never run against the live schema.
**Expires:** 2027-03-03
**Status:** candidate

### CAND-006 · two pop-up buttons over one launcher image · 2026-12-03

**Symptom:** The showcase launcher is one `<button>` (image + pill spans); a second pill for another dialog would nest buttons.
**Cause:** Interactive content inside a button is invalid HTML; `.cta` owns `::before` and `overflow: hidden`, so the stretched-pseudo card trick is not available either.
**Fix:** (12-03, later the same day: now the only launcher, for every showcase kind; `launcherDuo` and the single-button branch are gone, pills come from a `Pill[]` list in the page) `div.launcher` > a mouse-only image `ModalTrigger` (`tabIndex={-1}`, `aria-hidden`) + `.pillRow` (`pointer-events: none`) holding the real pill buttons (`pointer-events: auto`). Small per-step pop-ups on the page are a disclosure (`components/showcase/test-flow.tsx`), not the hash-synced Modal; step icons and copy are passed in as server-rendered nodes.
**Seen:** `src/app/[locale]/work/[slug]/page.tsx`, `src/components/showcase/showcase.module.css` (office-cost, uncommitted 12-03).
**Confidence:** medium: checked in headless Edge at five widths, eight pages.
**Expires:** 2027-03-03
**Status:** candidate

### CAND-007 · showcase page height budget and the default-worker test timeouts · 2026-12-03

**Symptom:** (a) A 30px heading above the Try-it icon line put office-cost 21px over at 1366×768 and a two-line-H1 automation page 17px over at 1440×900. (b) `pnpm test` at default workers times out the same three heavy suites (marketing chat-metrics, mirelo chat-tools, trucks pinned; 5 s limit); they pass alone and with `--maxWorkers=4`.
**Cause:** (a) The compact tier (`max-height: 840px`) has no spare height left on an automation page. (b) CPU contention on this machine, not the code under test.
**Fix:** (a) Anything new in the left column goes beside something, not above it (`.tryIt` is a row from 1024px), or it does not fit; 1024×768 already overflows on automation pages (14–102px). (b) `pnpm exec vitest run --maxWorkers=4` to tell a timeout from a failure.
**Seen:** `src/components/showcase/showcase.module.css` (uncommitted 12-03); three full runs.
**Confidence:** low: one session.
**Expires:** 2027-03-03
**Related:** CAND-006
**Status:** candidate
