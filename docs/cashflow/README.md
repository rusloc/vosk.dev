# Sline Cash Flow (ACME until 12-01) — "Cash flow demo" (`/work/cash-flow-demo`)

Status **2026-11-27: built, verified (AT-01…AT-15, AT-17 measured) and pushed (`96fa9a4` 11-26, `9c3249f`, `b42a69d`);
not loaded.** Checked 11-27 17:40: `cashflow_demo`'s 5 tables are empty, `cashflow_loader` / `cashflow_reader` exist
without login, `CASHFLOW_DATABASE_URL` is not in Vercel, the page answers 404 (hidden). The page shows as soon as
`CASHFLOW_DATABASE_URL` is set in Vercel, loaded or not, so the order is: passwords → load → Vercel env + redeploy.
Then the Power BI embed link (the page gets a "Power BI" button beside "Web report").

## Source

- Hand-off (read-only, owner named it): `C:\__PBI\PNL\.sync\acme cash flow\js-spec\` (README + `01`–`05`, 190 `CF-*`
  requirements, AT-01…AT-18; `mockup/` = the reference implementation, the mock wins over the spec). Entry note:
  `C:\__PBI\PNL\.sync\2026-11-26-acme-cash-flow-handoff.md`.
- Data generator: `C:\__PBI\PNL\.sync\data-gen\acme-cash-flow\` (Python 3.12, seed 42). Never write into `.sync`:
  generate with `--out` elsewhere (a venv + `generate.py --out <scratch>`; `verify.py --data <scratch> --no-rerun` = 73/73).

## Owner decisions (11-26)

Data in **Supabase `cashflow_demo`** (not Parquet in the build) · title **"Cash flow demo"**, slug `cash-flow-demo` · **no
Ask AI** · all open questions Q-01…Q-16 on the mock's defaults · Power BI flavour arrives later from rusloc/pnl.

## Amendments (owner, 12-01, after go-live; not pushed with the go-live)

| # | Change | Where |
| --- | --- | --- |
| 1 | One hover token `--hover: rgba(44, 58, 84, 0.5)` (#2C3A54 at 50 %) on every hoverable element (menu items, period tabs / options / chips / steppers, crumbs, ⓘ, sort toggles, heat row labels, Diagram nodes, statement and ledger rows); the same on `:focus-visible` (plus the orange outline). Solid navy (selected) items and the orange / navy action buttons get a 3 px ring of the token instead, so hover never looks like selection; data cards (Cash pop-up) get the ring too, a flood would hide their bars. A hovered statement row's grey bar turns navy. **Contrast:** ink on the hover over the card is 3.5–3.7 : 1, paper 2.9–3.0 : 1, so 4.5 : 1 is out of reach at 50 % with the palette; hovered text stays ink (the better of the two). AA would need ≈ 35 % (ink, 4.8 : 1) or ≈ 72 % (paper, ≈ 4.9 : 1, but then hover ≈ selected) | `cashflow.css` |
| 2 | Menu and Period panels: `--glassPanel` paper at 50 %, `blur(32px) saturate(1.8)` (with `-webkit-`); the `@supports not` fallback keeps them at 95 %. Ink on the panel over the statement, sampled: ≥ 9.5 : 1 | `cashflow.css` |
| 3 | Opening and closing cash drawn **to scale from zero**, 18 px navy with an orange base line, value printed on the bar (or beside it when short). When the larger balance is ≤ 2.5 × the largest movement (years, YTD, most ranges) they share the movements' axis, which grows to hold them; otherwise (a month's cash is 7–19 × its movements) they get an axis of their own from zero, named in the legend (`Balance, own scale 0–400,000`) and marked at its end on the balance rows; their rows skip the movements' grid lines. The clip + notch is gone. `barScales()` replaced `barAxisMax()` | `engine/statement.ts`, `engine/view.ts`, `views.tsx` |
| 4 | **Range** tab in the Period panel: by Months or Quarters, From / To selects (only data months, so always clamped to Jan 2024 – Oct 2026), "The start is after the end" + Apply disabled, the label on the trigger (`Oct 2025 – Oct 2026`, `Q3 2025 – Q1 2026`). Engine: mode `R`, `rangePeriod()` / `rangeMonths()`; every figure is the sum over the months, opening cash = first month's `cash_open`, closing = last month's `cash_close`. **Comparison:** the run of the same number of months right before the range (Oct 2025 – Oct 2026 vs Sep 2024 – Sep 2025; a quarter range vs the quarters before); none ("no prior period") when that run starts before Jan 2024; KPI tiles print it short (`vs Sep ’24–Sep ’25`). Reconciliation has a control key only when the range is exactly a month or a calendar year (to Oct 2026). URL: `p=r-2025-10-2026-10`, `p=rq-2025-3-2026-1`; old `m-` / `q-` / `y-` / `ytd` links unchanged. `fmtRange` prints both years across a year end. Tests: `engine/range.test.ts` (range = Σ months, cash ties to the month table, labels, priors, keys, URL) | `engine/calendar.ts`, `engine/url-state.ts`, `popups.tsx` |
| 5 | One edge for every pop-up and the tooltip: `1px solid rgba(44, 58, 84, 0.18)` + `inset 0 1px 0` paper at 70 % (paper, not white: the palette) | `cashflow.css` |
| 6 | The top-left square shows the Sline logo (inline SVG, `aria-label="Sline"`); the period moved to its own trigger left of the breadcrumb (calendar icon, label, chevron), and the Period panel opens under it | `cashflow-app.tsx`, `icons.tsx` |
| 7 | ACME → **Sline**: title `Sline Cash Flow`, company `Sline Advisory Services LLC`. **The data still says ACME** (manifest `company` = "ACME Advisory Services LLC", `dataset` = `acme-cash-flow/1`, in Supabase `cashflow_demo` and `data/cashflow/parquet`); the report shows `COMPANY` from `engine/copy.ts` instead of `ds.company`. A rebuild + reload would make the data match (owner's call); the CSS scope `.acme-cf` stays | `engine/copy.ts`, `engine/view.ts` |

## What exists

| Path | What |
| --- | --- |
| `scripts/cashflow-build.ts` | pack → `data/cashflow/parquet` (manifest + 4 Parquet, 65.7 kB) + `data/cashflow/checks/control_totals_usd.csv`; asserts AT-01 (1,554 control values / 38 periods), byte-identical rerun. `node --import tsx scripts/cashflow-build.ts --data <pack>` |
| `data/cashflow/sql/001-schema-and-roles.sql`, `002-schema.sql` | **applied 11-26** via MCP: schema, 5 tables, `cashflow_loader` / `cashflow_reader` NOLOGIN; 42501 proved on qbo, demo_sales, trucks_demo, mirelo_demo; advisors 0 lints; DB 65.3 % before |
| `scripts/cashflow-load.ts` | load + verify, as `CASHFLOW_LOAD_DATABASE_URL` (owner's machine) |
| `src/lib/cashflow/data/` | `manifest.ts` (FILES + strict Zod), `loader.ts` (errors name the file; `loader.test.ts`), `parquet-columns.ts` (the report's own vendored codec, ADR-0013 (h); was imported from trucks until 11-26 evening) |
| `src/lib/cashflow/engine/` | calendar, statement, direct (heat, ledger), quintile, metrics, format, self-check, nav (Esc stack), url-state (Zod codec, keys `p u v a l d c s pop g`; read once on open, never written back), copy, view (all view models) |
| `src/lib/cashflow/{artifacts,server}.ts`, `src/app/api/cashflow/[...path]/route.ts` | data route (reader, Session pooler 5432); `artifacts.test.ts` (whitelist, columns round trip) |
| `src/components/cashflow/` | `cashflow-app.tsx` (root: load, state from the URL on open, document keydown for Esc, pop-ups, tooltip), `views.tsx`, `popups.tsx`, `icons.tsx`, `cashflow.css` (mock CSS scoped to `.acme-cf`), `cashflow-fonts.ts` |
| `src/fonts/space-grotesk/`, `src/fonts/jetbrains-mono/` | self-hosted (`scripts/fonts-build.py`, two faces added; other fonts untouched) |
| Wiring | `js-reports.ts` (type, URL keys, `CASHFLOW_DATABASE_URL`), `js-report-lazy.tsx`, `work.ts` entry + gate (page hidden until the env var is set; other JS reports unchanged) |
| `package.json` | devDependency `hyparquet-writer` 0.18.0 exact (the build script only) |

Tests: `src/lib/cashflow/engine/engine.test.ts` (AT-02, AT-03 1,666/1,666, AT-04) and `units.test.ts` (AT-06…AT-10).

## Verified

**11-26 (first pass):** typecheck, lint, tests; headless walk-through on a mocked route (landing KPIs and statement = spec
02 § 4, Q3 2026 = 92 columns, Reconciliation 2025 44/44, palette 0 bad in 12 states).

**11-26 evening (subagents; harnesses in that session's scratchpad, not committed):**

| Check | Result |
| --- | --- |
| AT-01 build asserts | 1,554 / 1,554, byte-identical rerun |
| AT-03 self-check | 1,666 / 1,666 |
| AT-05 mock parity, 49 periods | 15,005 / 15,005 values (statement rows expanded + collapsed, 24 metrics + prior window, line totals, flows, heat cells and blocks); planted defects caught |
| AT-12 click-through | 36 / 36, 0 console errors or warnings |
| AT-13 layout at 1440 × 810 | 17 / 17 (Closing cash button vs delta: min gap 18.3 px over 98 states) |
| AT-14 palette | 20 / 20 states, 0 colours outside the set |
| AT-15 accessibility | 36 keyboard flows, focus returns to the opener, axe 0 violations in 14 states (contrast on the grain backgrounds comes back "incomplete", not judged), reduced motion 0 animated elements |
| Laptop, site popup | 1366 × 768 (scale 0.851) and 1440 × 900: no clipping, one scroll area per state |
| Showcase page | one screen, no scroll at 1440 × 900 and 1366 × 768; phone 390 × 844 scrolls 199 px |
| `pnpm build` | passes, no warnings |
| Security (read-only, MCP) | roles, settings, grants and schema ACL as trucks / nordmark; anon / authenticated no USAGE; advisors 0 lints |

Fixed on the way: 12 UI defects (duplicate banner / main landmarks, `aria-expanded` on a row → real toggle buttons, heat
grid role + live readout, focusable ledger region, focus into ⓘ pop-ups, focus after Expand / Collapse all and at the
calendar's ends, tooltips lost on scroll, Path step box width); the first mouse click on a scrolled heat grid was lost
(cursor moves on keyboard focus only now); the report no longer rewrites the showcase page's URL (utm_ keys kept);
`cleared` is checked, not cast; dead code removed (`tokens.ts`, `currentSec`, a re-export).

### AT-17 budgets

| Budget | Measured |
| --- | --- |
| CF-DAT-04 (≤ 150 kB) | pack 67.3 kB (ledger 45.5, manifest 11.5, control 5.6, month 2.7, statement-month 1.9); over the wire as columns 37.5 kB gzip |
| CF-NFR-01 | manifest, then the 4 tables in parallel (two round trips); `s-maxage=86400, stale-while-revalidate=604800`, names not content-hashed |
| CF-NFR-02 (≤ 300 kB gzip) | page first load 185.8 kB + report lazy JS 73.3 kB (Zod 31.3, hyparquet ~18–23, which the browser never runs) ≈ 259 kB, + 6.5 kB CSS |
| CF-NFR-03 (LCP ≤ 2.0 s, CLS ≤ 0.02) | dev: LCP 132 ms, CLS 0; click → statement painted 266 ms. **Measure on the deployed URL** |
| CF-NFR-04 (≤ 100 ms p95; largest ledger ≤ 1 s) | dev build (upper bound): p95 63 ms over 62 interactions; largest ledger (2025 Operating, 963 rows) 278–732 ms |
| CF-NFR-05 (5 / 10 / 500 ms) | one period's statement + metrics + flows median 0.019 ms; 2025 heat grid median 0.19 ms; full self-check ~21 ms |

## Not done

1. Owner, **in this order** (an empty table answers a cacheable 200, so env before load pins empty data on the CDN for a
   day): passwords for both roles (checked 11-27: both still NOLOGIN; SQL editor:
   `alter role cashflow_loader login password '<32+ chars>'; alter role cashflow_reader login password '<32+ chars>';`,
   then in `.env.local` `CASHFLOW_LOAD_DATABASE_URL` and `CASHFLOW_DATABASE_URL`, Session pooler, port 5432, users
   `cashflow_loader.howpxpdnjjzdwqrgxkee` / `cashflow_reader.howpxpdnjjzdwqrgxkee`) → `node --env-file=.env.local --import tsx scripts/cashflow-load.ts` ("verified 5
   artifacts, 0 differ") → Vercel `CASHFLOW_DATABASE_URL` (Session pooler, 5432) → redeploy. Redeploy after any re-run
   of `002-schema.sql` or reload.
   **✅ 12-01:** both roles LOGIN with SCRAM passwords (owner), `.env.local` set (owner), load run 12-01 ~18:09 from the
   owner's machine: "verified 5 artifacts, 0 differ", database 327 MB. **Left: Vercel `CASHFLOW_DATABASE_URL` → redeploy.**
2. **✅ 12-01 (read-only checks, except the `pg_stat_activity` line, which needs the live site):** rows 1 / 34 / 578 /
   2,838 / 777; `42501` for `cashflow_reader` on `pnl_demo.pl_p`, `mirelo_demo.loan`, `demo_sales.fact_order_line`,
   `qbo.fact_gl`, `trucks_demo.time_week`, for `cashflow_loader` on `qbo.fact_gl`, and for `trucks_reader`, `anon` and
   `authenticated` on `cashflow_demo.ledger`; the reader has SELECT only on its five tables (privilege check; a live
   delete test was declined by the owner); `get_advisors(security)` zero lints. Original list: row counts 1 / 34 / 578 / 2,838 / 777; `42501` denials on real rows (cashflow roles on qbo,
   demo_sales, trucks_demo; trucks_reader / anon / authenticated on `cashflow_demo.ledger`); reader cannot delete /
   truncate / update; `pg_stat_activity` shows only `cashflow_reader` from Vercel; `get_advisors(security)` zero lints.
3. **✅ 12-01 18:19 LIVE** (owner set Vercel `CASHFLOW_DATABASE_URL`, redeployed). Checked: five artifacts 200,
   `Cache-Control: public, max-age=300`; `nope.parquet` and an encoded traversal 404; POST 405; a query string still
   answers 200 (as the other reports: the carried data-route mitigation). Headless Edge: one "Web report" button, the
   report renders (Oct 2026: closing cash 315,129, net income (663), net change (36,103), OCF (18,781), DSO 46.4),
   0 console errors; the page fits at 1440×900 but scrolls **6 px at 1366×768** (showcase-fit task). `pg_stat_activity`
   line of item 2 not read yet. Original: the five artifacts 200 with the cache header, unknown / traversal names 404, POST 405; CF-NFR-03 on the URL.
4. **✅ 12-01:** Power BI version linked: `powerBi` on the work entry ("ACME Cash Flow", published to web from Fabric,
   `app.fabric.microsoft.com/view?r=…` as freight / marketing / trucks), so the page shows "Power BI" beside "Web report".
   The `cashflow` special case in `work.ts`'s filter is still there (owner's call to drop it; with the reader URL set it
   changes nothing).
5. ✅ 11-27 (`9c3249f`): hyparquet out of the popup chunk, the tooltip state out of the Board root, tables fetched with
   the manifest. Left (review notes): Board / ActivitiesView size, shared focus-trap and `routeSource` helpers.

**Deviation from CF-URL-03 (11-26 evening, review X2, as the other reports in the site popup):** the URL is read once
when the report opens and never written back, so the showcase page keeps the URL the visitor came with (utm_, gclid).
A deep link still opens the report in its state (verified: transactions, activities + sort, diagram groups, bad values
→ defaults); its query stays in the address bar while the visitor moves on. AT-12 #21 (a reload keeps `u=k`) and #33
(a bad query rewritten to `/`) cannot pass as written; their on-screen behaviour does. No "Copy link" (owner).

Not ported on purpose (spec): CSP / iframe embed contract (the report lives in the site popup), `localStorage` unit,
dead mock CSS. Deviation: `ledger.txn_date` is an ISO string, not date32.
