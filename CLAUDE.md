# VOSK.DEV — AI Coding Instructions

> For AI coding assistants working on VOSK.DEV. Pointers, communication rules, conventions. Keep it lean.
>
> _Amended 2026-10-20: the lead engine (`vosk_leads`) is **terminated**. Its Supabase objects, crons,
> Edge Functions, extensions and migration history were removed, and its docs left this repo (git
> history keeps them). Its companies list survives in `.log/report/2026-10-20-lead-engine-companies-export.html`.
> Leads are tracked by hand now; there is no second project driven from this folder._

## Delegate to subagents — critical priority rule (owner, 2026-11-27; amended 2026-12-04)

**To prevent context rot, use subagents to the maximum.** Delegate all work (building, reading across files, checks,
docs, logs) to subagents, in parallel where the parts are independent; the main chat is the managing flow: it scopes,
briefs, assigns disjoint files to each agent, reviews their results and hands the owner the outcome and the git block.
Each brief names the files the agent may touch, the ones it must not (another agent's), and whether it may build: one
`pnpm build` / `next start` at a time.

_Amended 2026-12-04 (owner): this is a critical rule, in force in every session, for main chat economy._

- **Stays in the main chat:** talking to the owner and the decisions that are theirs; a look-up or an edit whose target
  is already known and takes a few tool calls; appending to `.log/coms`.
- **Each brief also says** what the agent may do beyond editing (apply, deploy, spend) and what to return: the
  conclusion, the paths changed and the open questions, not file contents.
- **Results are claims.** The main chat checks the part that matters (a diff, a test run, a count) before reporting
  it to the owner as done.
- **No double work.** What is handed to an agent is not repeated in the main chat while it runs.
- **No named agent fits** → a general-purpose subagent, still not the main chat.

## The job flow — #1 priority, every day (owner, 2026-11-09)

_**Paused by the owner, 2026-12-01** ("skip job search and stuff > paused for now"): no job steps, day sheets or job-first
ranking until the owner resumes it. The routine below stands for when it does._

Paying clients or a high-paid job come before all site work. **`docs/job/README.md`** is the routine, the
`recruiter` skill (`.claude/skills/recruiter/`) the method, `.log/job/job-<date>.md` the day sheet. A day's first work
is its job steps; site tasks rank by what they do for the funnel. The agent prepares, the owner sends. Never invent a
fact or a posting. The owner's Excel is the tracker.

## Scope — this repo and its agent are a pair (decided 2026-10-22)

- **The agent's duty is the job flow (above), vosk.dev and help with client acquisition** (profiles, outreach copy,
  the funnel). Nothing else is driven from here.
- **Don't read, check or log other repos** (`C:\__PBI\QBO`, `C:\__PBI\Rayfin`, anything else) unless
  the owner names a specific folder. Their work, agents, skills and trails stay there.
- **Artifacts arrive through a `.sync` folder** the owner points to: report embeds, screenshots,
  data snapshots, instruction `.md` files. Take what's there and apply it in this repo; never write
  back into it or into the repo that produced it.
- Agents and skills for other repos' work (e.g. Rayfin / Fabric Apps) don't live in this repo's `.claude/`.

### Supabase — one project, separate tenants by schema and role (site showcase, `qbo`, site report data)

One project, ref **`howpxpdnjjzdwqrgxkee`**, region `eu-west-1`, org `sudo.opc` (free plan),
**named `vosk.dev` in the dashboard**. ~~The site itself never connects to it.~~ Since 2026-11-02 the
site connects only as the per-report read-only logins below.
_Amended 2026-10-20: the lead engine's `public` tables are gone; `qbo` is the second tenant._

| Schema | Owner | What | Reached by |
|---|---|---|---|
| `demo_sales` | **site showcase** | synthetic online-sales star schema — `docs/08-cube-sales-showcase.md` | **only** role `cube_reader`, **only** from Cube |
| `qbo` | **QBO P&L** — repo `rusloc/qbo`, `C:\__PBI\QBO` | QuickBooks P&L warehouse; that repo's `CLAUDE.md` and ADR-0008 | roles `qbo_etl` (ETL, dbt) and `qbo_reader` (Power BI) |
| `mirelo_demo` _(live 2026-11-03)_ | **site report data** — the Mirelo custom JS report | synthetic neobank / microlender sales; schema SQL in `data/mirelo/sql/`, loader `scripts/mirelo-load.ts`, read by `/api/mirelo/*` (`docs/mirelo/README.md`, 11-03) | `mirelo_loader` (load, from the owner's machine) and `mirelo_reader` (the site's server routes) |
| `marketing_demo` _(loaded 2026-11-05)_ | **site report data** — the ACME Marketing custom JS report | synthetic SaaS paid-acquisition data; schema SQL in `data/marketing/sql/`, loader `scripts/marketing-load.ts`, read by `/api/marketing/*` as columns (`docs/marketing/README.md`) | `marketing_loader` (load, from the owner's machine) and `marketing_reader` (the site's server routes) |
| `pnl_demo` _(loaded 2026-11-09)_ | **site report data** — the management P&L custom JS report | synthetic two-company P&L (334,700 + 88,012 fact rows, ops, the manifest's lookups); schema SQL in `data/pnl/sql/`, loader `scripts/pnl-load.ts`, read by `/api/pnl/*` as JSON columns in chunks of one version × 12 months (`docs/pnl/README.md`, 11-09) | `pnl_loader` (load, from the owner's machine) and `pnl_reader` (the site's server routes) |
| `trucks_demo` _(loaded 2026-11-09)_ | **site report data** — the ACME Trucks custom JS report | **real aggregated operating figures** under anonymised names (9,414 rows + manifest); schema SQL in `data/trucks/sql/`, loader `scripts/trucks-load.ts`, read by `/api/trucks/*` as columns (`docs/trucks/README.md`) | `trucks_loader` (load, from the owner's machine) and `trucks_reader` (the site's server routes) |
| `ceo_digest_demo` _(schema + roles created 2026-11-16, tables pending the owner's apply)_ | **site + n8n showcase data** — the Tidewell data chat with reports by email (11-16 evening; was the Monday KPI email) | synthetic SaaS SME (Tidewell): weekly MRR, marketing with clicks, cash, receivables, payables, plus customers and their invoices; SQL in `data/ceo-digest/sql/` 001–006, read through the `fn_*` functions of 006 (`docs/ceo-digest/chat-and-email.md`) | `ceo_digest_loader` (optional refill), `ceo_digest_reader` (the site's chat route, `CEO_DIGEST_DATABASE_URL`) and `ceo_digest_n8n` (the n8n email workflow's Postgres credential) |
| `cashflow_demo` _(schema + tables + roles created 2026-11-26, load pending)_ | **site report data** — the ACME Cash Flow custom JS report ("Cash flow demo") | synthetic QuickBooks Online services firm, Jan 2024 – Oct 2026 (34 + 578 + 2,838 + 777 rows + manifest, money in integer cents); schema SQL in `data/cashflow/sql/`, build `scripts/cashflow-build.ts`, loader `scripts/cashflow-load.ts`, read by `/api/cashflow/*` as columns (`docs/cashflow/README.md`) | `cashflow_loader` (load, from the owner's machine) and `cashflow_reader` (the site's server routes) |
| `livechat` _(SQL written 2026-11-26, not applied)_ | **site live chat** (Telegram relay, owner's spec 11-26) | visitor conversations and messages, deleted 90 days after the last message; SQL in `data/livechat/sql/`, read and written by `/api/livechat/*` and `/api/telegram/webhook` (`docs/livechat/README.md`) | `livechat_app` (the site's server routes; **read-write on its two tables only**, RLS policies for it alone) |
| `office_cost_demo` _(LIVE 2026-12-03, 001–005 applied and loaded; 006 `fn_book_stock` written, 007 (n8n read-only) at go-live. **Owner, 12-03: visitors never write to this schema**: their counts go to a public Google Sheet that n8n fills, and the report reads both)_ | **site report + n8n showcase data** — the Office cost month-end stock revision (12 offices' Excel counts checked against CRM book stock) | synthetic, 12 offices × 1,000 SKUs × 24 months (~288K CRM + ~288K count rows); SQL in `data/office-cost/sql/`, build `scripts/office-cost-build.ts` (`docs/office-cost/README.md`) | `office_cost_loader` (load, from the owner's machine), `office_cost_reader` (the site's server routes) and `office_cost_n8n` (the flow's Postgres credential, functions only) |
| `nordmark_demo` _(created 2026-11-15, load pending)_ | **site report data** — the Nordmark retail executive dashboard custom JS report | synthetic retail cubes (4,599 + 1,029 + 95 + 190 rows + manifest); schema SQL in `data/nordmark/sql/`, loader `scripts/nordmark-load.ts`, read by `/api/nordmark/*` as columns (`docs/nordmark/README.md`, 11-15) | `nordmark_loader` (load, from the owner's machine) and `nordmark_reader` (the site's server routes) |

_Amended 2026-11-02: **the site is a shopfront for reports, and report data lives in this project.**_
Each custom JS report (Track C) gets a schema of its own (`<report>_demo`: Mirelo first, then the
executive dashboard and the P&L) and reads it at runtime through the site's own server routes.
Report data does not ship in the Vercel build. **Neon** (hosted Postgres, a project per report) is
the agreed alternative when the 500 MB free plan runs out or `qbo` needs the room; the seeds, loaders
and roles are plain Postgres, so a move is a connection-string change.
_Exception (owner, 2026-11-24):_ the **freight forwarding sales report** (`/work/freight-sales-report`) keeps its custom
JS version's **Parquet in the repo build**, read in the browser (`hyparquet`, as the P&L did before 11-09): no
`<report>_demo` schema, no reader login, no `<REPORT>_DATABASE_URL`. Anyone can download those files, as anyone can
open its Power BI publish-to-web link. Built 11-24: `docs/freight/README.md`.

- **The site holds one credential per report: a `<report>_reader` login that can read its own
  `<report>_demo` schema and nothing else.** It never holds a credential that reaches `qbo`,
  `demo_sales` or any other schema; prove each new reader's denials on real rows (`42501`).
  Readers are hardened like `cube_reader` (`nobypassrls`, `noinherit`, low connection limit,
  `statement_timeout`, `search_path` = its schema, `default_transaction_read_only = on`), created
  `NOLOGIN`, and the owner sets the password. Their connection strings live only in Vercel env
  (`<REPORT>_DATABASE_URL`, server-only, **Session pooler, port 5432**: through the Transaction pooler the site's
  concurrent reads stall and can get another request's rows, found 2026-11-03; `server.ts` refuses a 6543 URL).
- The site does not talk to `demo_sales` directly: Cube does, as `cube_reader`, and `cube_reader` can
  read `demo_sales` and nothing else. **Never grant `cube_reader` anything outside `demo_sales`.
  Never expose `demo_sales`, `qbo` or any `<report>_demo` schema to the Data API** (`anon` /
  `authenticated` have no `USAGE` on any of them — keep it that way). `public` is empty.
- **Space:** the free plan's 500 MB is shared by every schema here. Measure the database before each
  report load and tell the owner the figure. _Amended 2026-12-01 (owner):_ suggest moving a report to Neon only once the
  database is past **90 %** (450 MB); below that, load into Supabase. (Was ~70 %.)
- **`qbo` is driven from its own repo and its own VS Code window, not from here.** Its migrations live
  in `C:\__PBI\QBO\supabase\migrations\`, and the project's migration history is `qbo`'s alone.
  Before a real client's books go in, `qbo` moves to a project of its own (`.log/report/2026-10-18-client-data-privacy-flows.html`).
- **`.mcp.json` is here**, scoped to this project — for the `demo_sales` seed and read-only checks.
- **Supabase MCP calls go through `db-chef`** _(owner, 2026-12-04)_. Chef is the one agent with Supabase tools:
  look-ups, SQL runs and applies. The main chat does not call `mcp__supabase__*` itself; it briefs chef and says in
  the brief whether chef may apply. Chef applies with `execute_sql` from a numbered SQL file and has no
  `apply_migration` (`schema_migrations` stays `qbo`'s).
- ⚠️ **Free plan allows 2 active projects and both slots are used** (`yaga` + this one). `fabrigate`
  and `newsmate` are paused and can't be restored without pausing one.
- **`demo_sales` is deliberately *not* a migration.** It is a drop-and-rebuild seed in
  `data/sales/*.sql` (site repo), applied via MCP `execute_sql` — so `schema_migrations` stays
  `qbo`'s. Re-run `004` after `001`; details in `data/README.md`.
- **`pg_net` and `pg_cron` were dropped on 2026-10-20** (only the lead engine used them), and with
  `pg_net` went the `PUBLIC` grant on `net` that `docs/08` §5 documents. Re-enabling `pg_net` brings
  that grant back — re-read §5 first.
- After any DDL here, run MCP `get_advisors(security)` — it must come back **zero lints**.

## Project identity — the site

- **Project**: VOSK.DEV — personal website of a **BI (Business Intelligence) consultant** (never "freelance/freelancer" in copy, owner 11-19).
- **Goal**: win clients — establish credibility, showcase dashboard/data work, convert visitors to leads.
- **Domain**: `vosk.dev`.
- **Canonical site URL at runtime**: `NEXT_PUBLIC_SITE_URL` env var — never hard-code the domain in code.

## Landing page — clean, no scroll (owner, 2026-11-19)

- **The home page is the hero and nothing else**: the topical H1 line, the headline, the lede, the two buttons
  (Work, Services); no proof bar since 11-19 (DP-600 lives on /about; working hours are not stated anywhere on the site). It fits the screen with **no scrolling** on desktop, laptop and phone.
- **No sections below the hero.** Case studies, prices, posts, service cards and contact blocks belong on their own pages
  (/work, /services, /blog, /contact), even when an SEO spec asks for them on the home page (spec T-03 was rolled back
  on 11-19). Anything added to the hero must still fit the screen; check it in a headless browser at 1440×900,
  1366×768 and 390×844 before shipping.

## Footer (owner, 2026-11-28; amended owner, 2026-12-02)

- **One short row on every site page:** "© VOSK {year}" · a green dot and "Available" · a "Privacy" link to /privacy
  (`components/footer.tsx`; owner 12-02: Privacy back in the footer, "Available for new projects" shortened to
  "Available"). Not on `/lp/*`. The /about hero keeps the long "Available for new projects" (`lib/about.ts`); /about has
  no Privacy button any more. The home page must still fit with no scroll: check 1440×900, 1366×768, 390×844 and
  360×740 after any change to it. The live chat launcher lifts above it. Privacy is in the row's muted colour, like the
  ©, never the link blue; underline on hover (12-02, round 4).
- **Privacy is a pop-up on the site pages (owner, 12-02, round 4):** `#privacy` on the shared Modal, mounted once in
  `app/[locale]/layout.tsx` (`components/privacy/`); its text loads on open, shared with the page (`PrivacyBody`). One
  delegated click listener turns every same-origin link to /privacy (footer, consent card, contact form) into the
  pop-up, so those links stay plain `/privacy` hrefs. **The `/privacy` page stays:** the no-JS fallback, and the target
  of the `/lp/*` pages (no pop-up there) and the Google Ads account.
- **The consent card is a compact bottom-left toast, at most 400 px wide (12-02),** that never covers a hero CTA. It and
  the `/lp/*` pages keep their own links to /privacy. "Change cookie choice" is in the privacy text (page and pop-up).

## Pricing (owner, 2026-12-02)

- **One source: `src/lib/pricing.ts`.** Every price, monthly hour count, budget band and delivery time on the site is
  built there: /services tiers and their JSON-LD (numeric `price` / `minPrice`), the showcase "Cost" / "Speed" rows and
  cost FAQ, the /contact budget select and promise, the /about timing, `/lp/fab` and the support page title.
  **Nothing else types a price**; `src/lib/pricing-drift.test.ts` scans `src/` and `content/` and fails on a typed
  "$…" or "… USD" outside its short allowlist (the source, tests, the demo reports' figures).
- **The rule:** price = hours × **$40/h** × (1 − volume discount), rounded to the nearest $100 from $1,000 up, $50
  below; discount 0 % under 60 h, 5 % at 60–79 h, 10 % at 80 h+. Every price lands at **$35–$45/h** (checked on import
  and in `pricing.test.ts`). The hourly rate is internal, never shown on the site.
- **Floors:** small from $500, medium from $1,200, large from $2,000, AI & n8n automation from $300, urgent $300+,
  initial call free; monthly support ~40 / 60 / 80 h at $1,600 / $2,300 / $2,900. Delivery: small from 6 hours, medium
  from 3 business days, large from 1 business week. A re-price is an edit of the hours or the rate there, nowhere else.

## About page (owner's redesign, 2026-12-02)

- Spec: `.log/report/page - about/SPEC.md`. One screen, no scroll at 1440×810 and 1280×720 (also with 16 client logos +
  8 certifications): hero (name + the owner's subtitle in the H1, "Microsoft Fabric & Power BI consultant, data
  engineer, AI agents & n8n automations"; more air title > subtitle > body; the body is the owner's seven bold-lead
  points, verbatim, the first across and six in two columns; service links; "Contact now" + "Let's work together ›",
  **no email anywhere on /about**, not on the page nor in its JSON-LD, owner 12-02 round 4), then Clients (order X5 ›
  Realweb › ISS › eapteka › Citilink, Latin logos), then Certifications, split by hairlines. No "Available for new
  projects" on the page (owner, 12-02 round 2). The photo is the business selfie (pointer cursor); the hover glitch
  (0.3 s since round 4, both directions, both faces cover-fitted to the whole frame) ends on the avatar, which carries a YouTube pill at its foot
  (`siteConfig.social.youtube`, the root until the owner gives the channel; a bare root stays out of `sameAs`) and
  returns on leave (`components/about/glitch-photo.tsx`). LinkedIn, GitHub and YouTube sit under the photo. Open
  since round 3 (owner to pick a fix): with 16 logos + 8 certs the page runs 80-90 px over; today's 5 + 1 fit. One server-rendered
  `#experience` pop-up on the shared Modal, titled "Let's work together": four stages with comments, the owner's
  timing (complex from 1 business week, medium from 3 business days, urgent from 6 hours), tools; no clients list.
  Content lives in `lib/about.ts` (Zod `.strict()`); a `[bracketed]` placeholder fails the build. Person `@id` =
  `{site}/about#kirill`, the author of every showcase case study. No Upwork link, no location.

## Ad landing pages — `/lp/*` (owner, 2026-11-20)

- **One page per ad campaign, built from the owner's design** (`.log/report/engineer-landing/` for `/lp/fab`,
  `.log/report/n8n-landing/` for `/lp/ai`, 11-22; `/lp/fabric` and `/lp/ai-automation` until 11-23).
  They live in `src/app/lp/` with a layout of their own (no site nav or footer; the proxy skips `lp/`); the page code is
  in `src/components/landing/` (one CSS module per page; the section dock is shared, `landing-dock.tsx`).
- **One way only:** a landing page links into the site (brand, /contact, /services, /privacy, a /work demo); nothing on the site links
  to a landing page. `noindex, follow`, no canonical, not in the sitemap, and **never disallowed in robots.txt** (Google
  must crawl a page to see its noindex, and the Ads crawler must reach it). The consent card and the lead source (R-07)
  run there as on the site.
- No invented proof: the design's "Clients" logo strip stays out until the owner supplies real logos.
- **Four colours only (owner, 11-23):** blue `#4F46E5`, orange `#FFA63D`, white `#FFF8E7`, black `#2A0C0F`. A tint or
  shade is one of them at an opacity (`rgba`) or a `color-mix` of two of them (muted text, paper shades, the Fabric
  stack layers); no other hex, no greens or greys. Shadows and masks alone use neutral black (`rgba(0, 0, 0, …)`, `#000`).

## Stack — the site

- **Next.js (App Router)** + **TypeScript strict** + **Tailwind CSS**, deployed on **Vercel**.
- **Single app at repo root** — NOT a monorepo. No `apps/*`, no `packages/*`.
  _Exception (owner, 2026-12-01):_ **`foundry/`** holds the Python + Azure code of the Microsoft Foundry showcases
  (first: `foundry/supplier-inbox/`, the Supplier Inbox Copilot: pipeline, agent, MCP, evals, dataset). It is not part of
  the Next.js app: excluded from `tsconfig`, ESLint and the Vercel build; its own Python deps and CI. The site gets only
  the showcase page and its server route under `src/`. Its records live in Supabase schema `supplier_inbox_demo`
  (owner, 12-01) with loader / reader roles like the other reports. New credentials it needs (Azure, Entra) still need
  an owner-agreed amendment of the Stack section before they go into Vercel.
- **Content**: local **MDX** files in `content/` (no CMS, no database).
- **Contact form**: Server Action + **Resend** (transactional email). No DB persistence at v1.
- **No** Supabase client / auth / ORM / component library **in this app** unless a new need is
  explicitly agreed. _Amended 2026-11-02:_ **the only database credentials in this deployment's env
  are the per-report read-only Postgres logins** (`<REPORT>_DATABASE_URL`, see the Supabase section).
  No Supabase API URL, anon / publishable / service key, or any login that can reach `qbo` (a
  client product's warehouse) may appear here. The Cube showcase still holds only a Cube URL + secret.
  _Amended 2026-11-06:_ plus **one LLM API key** (`CHAT_LLM_API_KEY`, server-only) for the report AI chat (ADR-0005).
  _Amended 2026-11-26 (owner's live chat spec):_ plus **one read-write login, `livechat_app`** (`LIVECHAT_DATABASE_URL`,
  Session pooler 5432), limited to schema `livechat`'s two tables, never a service key; and the Telegram bot token,
  chat id, webhook secret and reply allowlist (`TELEGRAM_*`, server-only). The widget (`components/livechat/`) mounts
  and the routes answer only when all five are set (`lib/livechat/config.ts`).
- **Agreed addition (2026-11-02):** a plain Postgres driver (`postgres`, exact version pinned at the
  build) for the report routes, chosen over a vendor driver so Supabase and Neon stay interchangeable.
- **Agreed additions (2026-09-27):** **Tremor** for the Cube showcase — the copy-paste components
  from tremor.so, vendored and modified in `src/components/tremor/` (Apache-2.0, `LICENSE` kept there),
  on `recharts` 3 + Radix (`tabs`, `toggle-group`, `toggle`, `slot`), `tailwind-variants`,
  `clsx` + `tailwind-merge`, `@remixicon/react`. They replaced `chart.js` (agreed 2026-09-21, removed).
  Not `@tremor/react` (React 18 / Tailwind 3 only, unmaintained), not `@cubejs-client/*` — native
  `fetch` covers the data. The vendored files are ours now: upstream stopped development in 2025.
- **Agreed addition (2026-10-22):** `hyparquet` (exact 1.31.5) for the P&L showcase, which reads static Parquet
  in the browser; IBM Plex Sans (+ Condensed) via `next/font`, scoped to that report only. Its own design
  system (Ledger tokens, CSS Modules) stays inside `components/pnl/`; the site keeps Tailwind and Geist.
- **Agreed addition (2026-11-05):** Manrope via `next/font` (`components/marketing/manrope-font.ts`), scoped to the ACME
  Marketing report's root, like IBM Plex for the P&L.
- **Agreed additions (2026-11-26):** `hyparquet-writer` (exact 0.18.0, **devDependency**, only `scripts/cashflow-build.ts`
  writes the cash flow pack with it); Space Grotesk + JetBrains Mono self-hosted via `next/font/local`
  (`components/cashflow/cashflow-fonts.ts`, `preload: false`), scoped to the ACME Cash Flow report's root.
- **Agreed addition (2026-12-03):** `exceljs` (exact version pinned at install, **devDependency**) for the Office cost
  showcase: only `scripts/office-cost-*.ts` write the Excel layouts, samples and the master template (real PivotTable)
  with it; nothing ships in the site bundle (`docs/office-cost/README.md`).
- **Agreed addition (2026-11-20):** Host Grotesk (+ Geist Mono) self-hosted via `next/font/local`
  (`components/landing/landing-fonts.ts`), scoped to the `/lp/*` landing layout, from the owner's design.
- **Agreed addition (2026-11-06):** `@anthropic-ai/sdk` (exact 1.5.0), the LLM SDK for the report AI chat: a closed set of
  tools over the report engine, run server-side in `/api/chat/<report>` (ADR-0005; `src/lib/chat/`,
  `src/lib/mirelo/chat-tools.ts`, `src/lib/marketing/chat-tools.ts`, `src/lib/pnl/chat-tools.ts`, `src/lib/trucks/chat-tools.ts`, `src/lib/nordmark/chat-tools.ts`, `src/components/chat/`).
  Mirelo and ACME Marketing (11-06), the P&L and ACME Trucks (11-09), Nordmark (11-15). Each report has a **metric catalogue** (`<report>/chat-metrics.ts`,
  a `get_metric` tool) and an **answer key** (`data/<report>/checks/chat-golden.csv`, checked in `pnpm test`; the
  chat-level eval `scripts/chat-eval.ts <report>` runs by hand). No text-to-SQL, no report data in the build.
- **Agreed addition (2026-11-16):** `@n8n_io/n8n-demo-component` (exact 1.0.20, on `lit`), n8n's `<n8n-demo>` web
  component for the n8n workflow showcases: it draws a workflow's canvas through n8n's hosted preview service, from a
  sanitized copy of the JSON in `data/n8n/` (`scripts/n8n-export.ts`: no credentials, ids or private host). Loaded only
  when the popup opens (`components/n8n-workflow.tsx`). Our n8n server is never linked from the site.
  _Amended 2026-11-16:_ the site's server may call **one** n8n webhook, server to server: the Tidewell chat's
  `send_email_report` tool POSTs to `N8N_DIGEST_WEBHOOK_URL` with `N8N_DIGEST_WEBHOOK_SECRET` (both server-only, never
  in client code or page copy). That is the only n8n URL the deployment holds.
  _Amended 2026-12-03 (owner):_ the Office cost report also reads **one public Google Sheet** (the visitor counts n8n
  writes), server-side, as CSV, with no credential (`OFFICE_COST_VISITOR_SHEET_ID`; the template and summary links are
  `OFFICE_COST_TEMPLATE_SHEET_URL` / `OFFICE_COST_SUMMARY_SHEET_URL`). **Owner, 12-03 evening: `/work/office-cost` is off
  the site until the template link and the sheet id are set** (with `OFFICE_COST_DATABASE_URL`); `/api/office-cost` still
  answers while the reader URL is set. Its rows are untrusted text: validated, stripped, capped (`src/lib/office-cost/visitor-sheet.ts`).

## Structure — the site

```
src/
  app/            → routes under [locale]/ (home, work, services, contact, blog) + layout, sitemap, robots
  app/api/        → superset/guest-token; mirelo/[...path], marketing/[...path], pnl/[...path], trucks/[...path], nordmark/[...path], cashflow/[...path] and office-cost/[...path] (the JS reports' data from Supabase); chat/mirelo, chat/marketing, chat/pnl, chat/trucks and chat/nordmark (the AI chat, ADR-0005); livechat/messages, livechat/email and telegram/webhook (the live chat, 11-26) — the Route Handlers
  proxy.ts        → locale rewriting middleware; excludes /api/*
  components/     → shared UI (nav, cards, contact-form, mdx-components, primitives)
  lib/            → content.ts (MDX seam), work.ts (showcase registry), schema.ts (Zod), env.ts, site.ts, metadata.ts
  lib/pnl/        → the P&L showcase's engine, loader and state (framework-free); components/pnl/ its UI
  fonts/          → self-hosted woff2 for next/font/local, built by scripts/fonts-build.py (OFL). Never next/font/google:
                    its build-time download failed 3 of 5 production builds on 11-18
content/
  blog/*.mdx      → articles
data/             → synthetic demo warehouses as plain SQL: P&L (Superset), sales/ (Cube); <report>/parquet + checks + sql for the JS reports
public/images/    → work/<slug>/… and blog/<slug>/… assets
public/data/freight/ → the freight sales report's Parquet, shipped as delivered (11-24); engine lib/freight/, UI components/freight/
data/pnl/parquet/ → the P&L showcase's frozen data (Parquet + manifest; was public/data/pnl until 11-09, now loaded into pnl_demo); spec and decisions in docs/pnl/
```

- **`src/lib/content.ts`** is the single seam for reading/listing/validating MDX — pages consume it, never touch the filesystem directly (keeps a future CMS swap cheap).
- **`/work` is not MDX.** Showcases are entries in **`src/lib/work.ts`** — a discriminated union by
  `platform` (`power-bi` | `superset` | `cube` | `js` | `automation`), per `ADR-0002`. There is no `content/work/`.
  Every showcase page is text plus one button, "Power BI" (a Power BI report) or "Web report" (drawn on
  the site: JS, Cube, Superset); the report opens in a popup. No platform pill on the page or the card (11-04).
  A showcase with two formats of one report (a `js` entry with `powerBi`) has two such buttons side by
  side, "Power BI" and "Web report", each opening its report in the popup.
  The `cube` entry is not an embed: the page queries Cube server-side and draws the dashboard
  itself (`components/sales-dashboard.tsx`); it is hidden until `CUBE_API_URL` + `CUBE_API_SECRET` are set.
  An `automation` entry (11-16) is an n8n workflow: its text, then a visible "Try it yourself" icon line (its
  `test.flow`, required for every automation entry, 12-03), then the pills on the screenshot.
  **Pills on the screenshot (owner, 12-03):** one row at the image's foot. Automation: "Workflow", plus "Report" when it
  has a web report or "Ask AI" when it has a data chat. Report showcases: "Report", plus "Ask AI" when the chat is on.
  The agent entry keeps "Watch the agent run".
- **A showcase page fits one screen, no scroll, on desktop (owner's redesign 2026-12-02, replaces the 11-25 / 11-27
  grid; spec `.log/report/page - showcase/SPEC.md`):** the back link (`components/back-link.tsx`, circle + "Back to
  showcase"; no visible breadcrumb, the BreadcrumbList JSON-LD stays, 12-02), then two columns from 1024 px. Left: chips,
  H1, lede, three bullets, an automation entry's "Try it yourself", the CTA row, the same on every showcase (owner,
  12-03: no Ask AI there, it is a pill on the screenshot): "Contact now" with "Free first call" centred under it and
  "See pricing ›" as a text link styled like /about's "Let's work together ›" at 14 px, round 5; no "Available" and no
  case-study button, 12-02 round 4). Chips are all one dimmed style, none black. Right: the screenshot launcher and "At a
  glance", which carries two rows "Cost" and "Speed" (round 5; were one "Estimated cost & delivery" row)
  (each item's `size` in `showcase-pages.ts`, `estimate()`: the price and delivery time by size, any `automation` entry
  at the automation floor, all read from `src/lib/pricing.ts`, see "Pricing" below). A bottom strip holds only "More:" with two related
  items (no Try-it steps, 12-02; an n8n demo's test steps are at the top of its `#workflow` pop-up). Everything long opens in a server-rendered pop-up on the shared Modal (`components/dialog/modal.tsx`,
  a native `<dialog>` synced to the URL hash): `#report` (a "Power BI | Web report" switch for two-format reports; the
  iframe is created only on open; no open-in-new-tab button in its header; a "Fullscreen" button, round 5, puts the shown
  format fullscreen through the Fullscreen API, not drawn where element fullscreen is not offered, e.g. iPhone Safari), `#workflow`, `#chat`, `#case-study` (no
  trigger since round 4: it stays in the HTML as the page's long SEO text, a `#case-study` link opens it). "Contact now" opens the live chat when the chat
  is on, `/contact?from={slug}` otherwise (`components/livechat/contact-chat-link.tsx`), and the form sends `from` to
  the owner's email; the nav's "Message" stays a link to `/contact`. No "Open in n8n" link (the n8n server is never
  linked). Page copy beyond `work.ts` lives in `lib/showcase-pages.ts` (Zod `.strict()`); a `[bracketed]` placeholder
  fails the build; missing facts are left out, never invented. `details` is **three bullets of one sentence each**:
  what the report is about, its metrics, the tech under the hood (`work.test.ts` checks it); descriptions are 140–160
  characters. Measure 1440×900, 1280×800 and 1366×768 (no scroll) and 768 / 375 (order) after any change.
- **Buttons (owner, 11-25; 12-02; 12-02 round 3):** one look, `components/cta-button.module.css`: black (`.cta`, the nav
  "Message"), orange (`.cta .accent`, the consent card's Accept and the hidden booking link) and white (`.cta .outline`,
  the secondary, e.g. "See pricing", "Ask AI", Copy); each one hovers with the home "Showcase" button's blue slide.
  **The home "Showcase" button is the benchmark: every button on the site pages has its size** (40 px tall, 20 px side
  padding, 14 px Geist 500, 6 px radius; `.lg` / `.md` are retired aliases of it) **and no border**; only the consent
  toast and the live chat keep `.small` (28 px), and icon controls, chips, tabs and the pop-up close keep theirs. The
  one bordered button is the screenshot launcher's pill ("Open interactive report" / "View the workflow"): a 2 px ring
  in the site orange. Every "Contact now" / "Contact me" button is `.cta .flare`: the site orange (`--accent-rgb`,
  `#FF991C`), the benchmark's hover (the glare fades out under it), and a diagonal white glare under the label once
  every 2 s (none under reduced motion). No `bg-primary` buttons on the site pages. The contact form's send button is "Message", orange with the glare (`.cta .flare`; owner, 12-02 round 5; was a black "Send message", 11-26). **Links are `#4F46E5`** (`text-primary`,
  `--c-link` on the token pages; 5.9:1 on the cream), text buttons too.
- All pages are Server Components / statically rendered. `[slug]` routes use `generateStaticParams()`. Client components are the exception (contact form, theme toggle, mobile menu) — mark them `'use client'`.

## Available agents & skills

_Roster brought up to date 2026-12-04._ Sub-agents live in `.claude/agents/`; each keeps its own notes in
`.claude/agent-memory/<agent>/`. **Pick the typed agent whose row fits; `general-purpose` is for work no row covers**
(the log trail, docs, job sheets, research, one-off checks). A task that spans two rows is split into two briefs with
disjoint files.

| Say     | Agent                        | Owns in this repo                                                                                                                                                                                                                        |
| ------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| nerd    | `nextjs-react-nerd-reviewer` | Building and reviewing the site: pages, layouts, components and styles under `src/app/` and `src/components/`, route handlers, perf. The default for a design round on a page. Also the code review of a diff (it has the Fallow skill) and the read-only audit of the whole codebase: speed, layout, duplication, what to refactor first. |
| otto    | `ai-automation-engineer`     | n8n flows (`data/n8n/`, the n8n MCP server, `scripts/n8n-export.ts`), the Foundry showcases (`foundry/`), and the report chats (`src/lib/chat/`, `src/app/api/chat/*`, `scripts/chat-eval.ts`). Also which model fits which task, and embeddings and retrieval (the `ai-engineering` skill). Say whether it may change a live flow or spend on model runs. |
| chef    | `db-chef`                    | Postgres schema / RLS / grants on the shared Supabase project: the `demo_sales` seed and `cube_reader`, the `<report>_demo` schemas and their loader / reader roles. The site has no database; `qbo` has its own chef in its repo. Owns the Supabase MCP: every look-up and every apply through it goes to chef. Say whether it may apply; without that it returns the SQL file and a plan.      |
| hunter  | `qa-test-hunter`             | Tests, security, edge cases, RLS policy audits.                                                                                                                                                                                          |
| archi   | `web-app-architect`          | Architecture / stack / security decisions.                                                                                                                                                                                               |
| —       | `ga-gtm-admin`               | GA4 and GTM, through the `ga` and `gtm` MCP servers. Say whether it may write and whether it may publish; without that it returns a plan.                                                                                                |
| dreamer | `dreamer`                    | Memory upkeep over `.log/`, agent memory and `.optima/`. Runs on its own after a confirmed day close and at the start of a day (any past day with logs and no dream file); the owner can also force a run ("run dreamer"). `dream-scout` is its log reader, not for direct use.                                                                             |

**Skills** live in `.claude/skills/`: 18 folders (roster checked 2026-12-06). A preloaded skill is in its agent`s
context from the start; any other is loaded by name with the Skill tool, by the main chat or by an agent. A skill
that is not in the two tables below is not installed here.

| Agent | Preloaded skills |
| --- | --- |
| `nextjs-react-nerd-reviewer` | `front-end-web-dev-guru`, `nextjs-react-code-reviewer`, `fallow-codebase-review`, `agent-memory`, `optima` |
| `ai-automation-engineer` | `ai-engineering`, `agent-memory`, `optima` |
| `db-chef` | `db-schema-architect`, `pg-sql-dev`, `agent-memory`, `optima` |
| `qa-test-hunter` | `qa-testing-engineer`, `fallow-codebase-review`, `agent-memory`, `optima` |
| `web-app-architect` | `web-app-architect`, `ui-ux-designer`, `agent-memory`, `optima` |
| `ga-gtm-admin` | `optima`; it loads the `ga-gtm-admin` skill itself before its first GA or GTM call |
| `dreamer` | `dream`, `agent-memory`, `optima` |
| `dream-scout` | none |

Every working agent preloads `optima` (since 2026-12-04): it runs the Optima start step at the start of a task and logs
lessons that would hold in another project to `.optima/`. `dream-scout` is a read-only log reader and has none.

| Skill loaded on demand | For |
| --- | --- |
| `recruiter` | the job flow (see above) |
| `text-writer` | copy and docs in the owner`s voice (see Writing voice) |
| `seo-site-optimizer` | technical SEO, metadata, structured data, Core Web Vitals |
| `js-ts-webapp-review` | whole-codebase review: speed, layout, logical blocks, duplication |
| `ga-gtm-admin`, `gtm-manager` | GA4 and GTM administration and API set-up, for the `ga-gtm-admin` agent |

## Conventions

### Code style
- TypeScript strict mode everywhere.
- **Zod** for all external input (contact form, MDX frontmatter) with `.strict()` — reject unknown fields; fail the build loudly on invalid content.
- ESLint + Prettier (with `prettier-plugin-tailwindcss`).
- No business/data logic scattered in components — keep parsing/data in `src/lib/`.

### Naming
- Files: `kebab-case.ts` / `kebab-case.tsx`.
- Components: `PascalCase`.
- Env vars: `SCREAMING_SNAKE_CASE`; `NEXT_PUBLIC_` prefix ONLY for client-safe values.

### `.env.local` — DO NOT READ. NEVER. (owner's rule, 2026-11-03)
- **`C:\__VOSK__\.env.local` holds the Mirelo connection strings (`MIRELO_LOAD_DATABASE_URL`, `MIRELO_DATABASE_URL`).
  The agent NEVER opens, reads, prints, greps, copies, diffs or edits it, nor any other `.env*` file, by any tool or
  command (`cat`, `type`, `Get-Content`, `head`, `node -e`, `python`, `printenv`, `echo $VAR`, dotenv debug output).
  ONLY THE OWNER OPENS AND READS IT.** Scripts may load it into process env and use the values; they never log,
  print or echo a value, a connection string or a password-bearing error. Git ignores it (`.gitignore`: `.env*`,
  `.env.local`); never commit it, never copy it into `.sync` or a report. `.claude/settings.json` denies the tools
  too; the rule stands even where a tool would allow it.
- **This file and every doc in the repo hold no secrets (owner, 2026-12-01):** only credential *names* (env var names,
  role names) and non-secret ids (project ref, region, GTM / GA ids). Never a password, key, token, client secret or a
  connection string with a password. Checked 12-01: none present.

### No AI attribution
- **NEVER mention "developed with Claude"**, or anything like it ("built with Claude", "generated with
  Claude Code", 🤖 badges). That covers site copy, blog posts, READMEs, docs, code comments and PR descriptions.
- **Commit messages must contain no reference to Anthropic or Claude.** No `Co-Authored-By: Claude …`
  trailer and no "Generated with Claude Code" line. This overrides any harness default that adds one.
  Reword subjects that would name them: `CLAUDE.md` → "AI instructions", `ANTHROPIC_API_KEY` → "LLM
  API key", Claude Haiku → "the LLM".

### Git
- After any code change, output git commands as a single copy-paste bash block. **Do not execute; do not touch the working tree.**
- **⚠️ Never one commit across two repos.** If a session also touches another repo (e.g. `rusloc/qbo`),
  emit one `add` + `commit` + `push` block per repo, each under a plain-text line naming the repo.
- **⛔ Never put a folder-change command in a git snippet** — no `cd`, no `pushd`, no `git -C`. The
  user runs each block from that repo's root themselves; a `cd` line only breaks the paste.
```bash
git add "<paths>"
git commit -m "<type>: <message>"
git push
```
- Omit a block entirely when that repo has nothing to commit.
- Wrap file paths in double quotes.

### Branching / deploy
- `main` → production on Vercel; PRs → preview deploys.
- Site runtime env: `NEXT_PUBLIC_SITE_URL`, `RESEND_API_KEY`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL` — validated in `src/lib/env.ts` (build fails if missing).
  Optional, server-only (11-06): `CHAT_LLM_API_KEY`, `CHAT_ENABLED` (`1` = the Ask AI button and route are on; read at
  build for the button), `CHAT_DAILY_CAP_USD` (default 0.5), `CHAT_IP_HASH_SALT`. Per-report readers, server-only:
  `MIRELO_DATABASE_URL`, `MARKETING_DATABASE_URL`, `PNL_DATABASE_URL`, `TRUCKS_DATABASE_URL` (11-09), `NORDMARK_DATABASE_URL` (11-15), `CASHFLOW_DATABASE_URL` (11-26), `OFFICE_COST_DATABASE_URL` (12-03); a JS report whose reader URL is unset
  shows no "Web report" button (`isJsReportLive`); `/work/cash-flow-demo` stays hidden until its URL is set (its Power
  BI link came 12-01; the gate was kept). Tidewell data chat (11-16), server-only: `CEO_DIGEST_DATABASE_URL`,
  `N8N_DIGEST_WEBHOOK_URL`, `N8N_DIGEST_WEBHOOK_SECRET` (`src/lib/ceo-digest/config.ts`); `/work/ceo-digest` stays hidden
  until all three are set. Live chat (11-26), server-only: `LIVECHAT_DATABASE_URL`, `TELEGRAM_BOT_TOKEN`,
  `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ALLOWED_USER_IDS`; off until all five are set.

### Testing / verification
- **Site**: run `pnpm typecheck && pnpm lint && pnpm build` before considering a change done. Manual /
  browser verification on the Vercel preview deploy (parity with production), not just `localhost`.
- **Access checks on real rows.** An empty table returns `[]` whether a grant or RLS works or not —
  prove a denial against data (`set role …` → `42501`), never against an empty relation.
- **"Succeeded" is not health.** A scheduler's `succeeded` can mean only "the call was queued": on
  2026-09-20 the lead engine's enrichment failed for 36 hours behind green runs. Check the rows that
  should exist, not the job status.

## Logging (lightweight)

**The trail lives in `.log/` at this repo's root.** Work in another repo (e.g. QBO) is logged in that
repo's own trail; it appears here only when it touches the shared Supabase project.

- `.log/coms/coms {yyyy-mm-dd}.md` — append a one-line entry per user request + brief response to today's file (create it if absent; one file per day, sibling to `.log/plan/` and `.log/daily/`). Tag `#decision` / `#idea` / `#bug` inline for grep. That's the whole routine — no daily/weekly/day-close ceremony unless the user asks to expand it.
- **Derive counters, never increment them.** Ages and tallies ("Nth day untracked", "Nth board survived") must be computed from a stated origin date/commit each time they're written. A restated number is never re-derived and always drifts — it has three times in this trail.
- **A session that crosses midnight logs each commit to its own date, and does not close the new day.** Closing a day that is 20 minutes old leaves the calendar day with a closed daily and no plan, and pushes every board counter a day ahead.

## Writing voice (owner, 2026-11-17)

- **Keep analyzing the owner's writing style** from `.log/coms/` and their chat prompts, and keep picking samples into
  the `text-writer` skill: `.claude/skills/text-writer/references/owner-voice.md`. Add a dated sample whenever the owner
  rewrites a draft, rejects a phrasing, or gives format feedback ("too long", "unhuman", "punchy"): the original line,
  their version verbatim, and one line on what it teaches. Update "What the samples teach" when a pattern repeats.
- Anything published under the owner's name (LinkedIn, blog, outreach) goes through the `text-writer` skill and that file.

## Core coding rules

1. **Think before coding** — state assumptions, surface tradeoffs, ask when genuinely unclear. Don't pick silently between real alternatives.
2. **Simplicity first** — minimum code that solves the problem. No speculative abstractions, no unrequested config/flexibility, no error handling for impossible scenarios. If 200 lines could be 50, rewrite.
3. **Surgical changes** — touch only what the task requires. Match existing style. Don't refactor what isn't broken; remove only the orphans your own change created; mention pre-existing dead code, don't delete it.
4. **Goal-driven** — turn tasks into verifiable goals ("add validation" → "write tests for invalid input, make them pass") and loop until verified.
