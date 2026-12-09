---
name: candidates
description: Single-sighting observations awaiting a second hit (CAND-NNN), each with an expiry
metadata:
  type: project
---

<!-- next-id: CAND-013 -->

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

### CAND-008 · a public Google Sheet as a report source · 2026-12-03

**Symptom:** (a) A sheet read with `next: { revalidate: 60 }` hit Google on every request. (b) A wrong tab name still answered 200 CSV. (c) Local "off" check still showed the tab.
**Cause:** (a) `dynamic = "force-dynamic"` on the route switches off the fetch data cache. (b) `gviz/tq?tqx=out:csv&sheet=<name>` answers with the FIRST tab when the name is missing; it also drops text cells in a mostly-number column. (c) Chrome honours `stale-while-revalidate` locally (Vercel strips it); a reused Edge profile served the last run's answer.
**Fix:** (a) No `force-dynamic` on a GET that reads `req` (it is dynamic anyway); proven: 3 requests, 1 upstream hit. (b) Check the header row; empty quantity = null. `export?format=csv` needs a gid and redirects (307). (c) Delete the scratch Edge profile between runs. Test seam with no production code: `NODE_OPTIONS=--require mock.cjs` replacing `globalThis.fetch` before Next wraps it.
**Seen:** `src/lib/office-cost/visitor-sheet.ts`, `src/app/api/office-cost/[...path]/route.ts` (uncommitted 12-03).
**Confidence:** medium: reproduced locally on 16.x, not on Vercel.
**Expires:** 2027-03-03
**Related:** PG-004, CAND-005
**Status:** candidate

### CAND-009 · escapes for invisible characters get rewritten on the way to a file · 2026-12-03

**Symptom:** A regex written as `​-‏…` landed in the file as the literal invisible characters (git showed the file as binary once).
**Cause:** The shell / tool layer decodes `\uXXXX` in command text.
**Fix:** Build such classes from code points (`UNSAFE_RANGES` in `src/lib/office-cost/shape.ts`), `String.fromCharCode` in tests; write multi-line edits as a script file, then run it.
**Seen:** `src/lib/office-cost/shape.ts` (12-03). Earlier, same family: codebase-reviewer's 11-25 note that regex backslashes get mangled in heredocs and `node -e` (write scripts with the Write tool), now in `tools-here.md`; merged 2026-12-06, judge on the next hit whether it counts as the second sighting.
**Confidence:** low: one session.
**Expires:** 2027-03-03
**Related:** tools-here.md
**Status:** candidate

### CAND-010 · pop-up data rides the lazy chunk, the page gets a stamp · 2026-12-04

**Symptom:** A pop-up's data passed as a prop from the server page lands in every page view's RSC payload (~100 kB for the supplier inbox replay) though few open the pop-up.
**Cause:** Props of a `next/dynamic` client component are serialised with the page, whatever the chunk split.
**Fix:** The server seam validates the JSON with Zod at build and returns a small stamp; the `dynamic()` loader imports the component and a client-safe `replay-data.ts` together (`components/supplier-inbox/replay-lazy.tsx`). Data chunk 84 kB / 18 kB gz, page HTML unchanged.
**Seen:** `src/lib/supplier-inbox/replay.ts`, `replay-data.ts` (12-04). Second sighting of CAND-008's last part too: `pricing-drift.test.ts` failed on a dollar figure in a code comment (`stages.tsx`).
**Confidence:** low: one use.
**Expires:** 2027-03-04
**Related:** PERF-001, PERF-002, CAND-008
**Status:** candidate

### CAND-011 · home hero: text column width drives the topic line and headline shape; text sizes follow it (cqi) · 2026-12-06

**Symptom:** With the node chain at 420 px the uppercase H1 line ("Complete data analytics and engineering consulting", 14 px, .14em, 512.6 px of text) wrapped at every desktop width; a 1024 px window (15 px scrollbar gutter, `scrollbar-gutter: stable`) gives a 513 px column, 0.4 px spare.
**Cause:** The nav is 1024 px (976 content); the chart needs 400 px (116 axis room + 284 for 42 mono chars), the gap 48, so text = 528 max inside the nav's edges.
**Fix:** (12-06 evening, owner "+10%") hero `lg:pl-[max(24px,50%-488px)]` = the nav's inset (padding % = page width), `lg:pr-[max(24px,50%-540px)]`: chart steps 52 px past the nav's right edge, text 580. Sizes `max(today, k·cqi)` on a `lg:@container` text column, so wrap is width-invariant. Check headline line texts, not just line count. (12-06 night) The lede is now line spans (`sm:block`, inline on phones): at 1280×720 the text block is 525 px in a 531 px box, 6 px spare: anything added to the hero must come out of it; 360×740 overflowed 22 px with block lines. (12-06 late, lede v6) Phones below 640 px now take `py-3` hero padding and `mt-8` above the buttons: 360×740 has 11 px spare, 1280×720 6.3 px (lede 6 rows); 375×667 overflows (not a checked size).
**Seen:** `src/app/[locale]/page.tsx`, `components/node-chain.tsx` (12-06).
**Confidence:** low: one use.
**Expires:** 2027-03-06
**Last-refined:** 2026-12-06
**Related:** CAND-007
**Status:** candidate

### CAND-012 · home node chain: nodes sit on the fixed backdrop bars (pitch in CSS, centres measured) · 2026-12-07

**Symptom:** Owner wants each collapsed node on its background bar's vertical centre; the bars are a fixed, viewport-centred flex column (10vh + 2.5vh gap), the chain sits in the hero grid between a 57 px nav and a ~52.5 px footer.
**Cause:** The bar pitch is CSS-computable (12.5vh) but the chain's offset in the viewport is not (nav/footer/text heights).
**Fix:** `--pitch: 12.5vh` on `.root`: server render places rows at `calc(30px + i*var(--pitch))`, chain height `calc((n-1)*pitch + 60px)` (no layout shift); an effect measures bar centres and writes px into `--y` per row (pre-hydration error 2.25 px, after 0.00-0.01 px at 1440×900, 1366×768, 1280×720, 1024×768). Label absolute on `--y0`. Open row anchored on its node (top y-62, height 116): clear of neighbours while pitch ≥ ~72 px (window ≥ ~576 px tall).
**Seen:** `components/node-chain.tsx`, `node-chain.module.css` (12-07).
**Confidence:** low: one use.
**Expires:** 2027-03-07
**Related:** CAND-011
**Status:** candidate
