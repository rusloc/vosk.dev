# vosk.dev SEO checkup, 2026-11-28

Checked on production `https://vosk.dev` on 2026-11-28 ~01:30–01:45 (+03), origin/main `66ac195`, Vercel cache HIT.
Method: `seo-site-optimizer` audit playbook (crawl, render, index, on-page, experience). Plain browser and Googlebot user
agents; every sitemap URL plus `/privacy`, the three `/services/*` drafts, the two noindexed tag pages, `/lp/fab`,
`/lp/ai`, `/work/cash-flow-demo`, `/ru`, `/en`. Read-only: no source edited, no build run.

**Not reachable:** Google Search Console (no GSC MCP or API in this session), so index coverage, Google-chosen
canonicals and queries are unverified. PageSpeed Insights API returned 429 (anonymous daily quota used up); lab numbers
below come from headless Edge over CDP instead. GA4 (property 565065076, read-only MCP) was used for channel counts.

## Summary

The technical base is clean: no stray noindex, every sitemap URL is 200 with a self canonical, redirects are single
permanent hops (except `http://www`, two), real 404s, valid JSON-LD on every template, all OG images 200, no internal
link to a 404 or a redirect, lab LCP under 1.8 s on a throttled phone with CLS 0. Nothing is Critical. The gap is
upstream of the code: GA4 shows **zero Organic Search sessions** since tracking started on 11-18, and without Search
Console nobody can say whether Google has indexed the pages. The one regression since the spec: the home, /about and
/contact meta descriptions fell to 108–117 characters when the hours and "freelance" were removed on 11-22.

Counts: **Critical 0 · High 1 · Medium 2 · Low 7**.

## Findings

### High

**H-1. No organic traffic seen; index state unknown.**
- URL: whole site.
- Evidence: GA4 sessions 2026-11-18 → 11-27 by default channel: Direct 23, Paid Search 5, Unassigned 1, Organic Search 0.
  GA counts only visitors who accept the cookie card, so the real number is higher, but zero over ten days is a
  signal. Last recorded GSC state (memory, 10-02 / 11-06) predates the 11-18 → 11-27 title, description, /about and
  showcase changes; whether the sitemap was resubmitted after Block 1 (spec §7, input I-02) is not recorded.
- Fix (owner, no repo change): in Search Console open Pages (indexed vs "Discovered / Crawled, not indexed"),
  resubmit `https://vosk.dev/sitemap.xml` (27 URLs now), URL-inspect and request indexing for `/`, `/about`,
  `/services`, `/work` and the three newest showcases (`/work/ceo-digest`, `/work/freight-sales-report`,
  `/work/executive-dashboard`). Then read Performance → queries for 28 days.
- Verify: GSC Pages report "Indexed" count vs 27; `site:vosk.dev` in Google; GA4 Organic Search > 0 within 2–4 weeks.

### Medium

**M-1. Home, /about and /contact meta descriptions below 140 characters (regressed 11-22).**
- URLs and evidence:
  - `/` `<meta name="description" content="Power BI and Microsoft Fabric consultant: reports, data models, n8n automations and AI chats over your data.">` (108). Same string in `og:description`, `twitter:description`, the manifest and the `ProfessionalService` JSON-LD.
  - `/about` "Kirill Vosk, Power BI and Microsoft Fabric consultant with the DP-600 certificate. Based in Turkey, working remotely." (117)
  - `/contact` "Get in touch about a Power BI, Fabric, automation or analytics project, by form or email. BI consultant in Turkey." (114)
  - On 11-18 they were ~150; commit `199a295` (11-22) cut "freelance" and "EU and UK hours" without refilling.
  The home page is hero-only by the owner's rule, so the snippet carries most of the click for brand and name searches.
- Fix: `src/lib/i18n/en.ts` → `meta.description` (line 15), about `metaDescription` (line 216), contact
  `metaDescription` (line 271–272). Drafts for the owner, run through `text-writer` first; facts only, no hours, no
  "freelance":
  - home (145): "Power BI and Microsoft Fabric consultant, DP-600 certified: reports, data models, n8n automations and AI chats over your data. Free initial call."
  - about (155): "Kirill Vosk, Power BI and Microsoft Fabric consultant with the DP-600 certificate. Based in Turkey, building reports, data models and automations remotely."
  - contact (~145): "Get in touch about a Power BI, Fabric, n8n automation or AI data chat project, by form or email. BI consultant based in Turkey, working remotely."
  Bump `SITE_UPDATED` in `src/app/sitemap.ts`.
- Verify: `curl -s https://vosk.dev/ | grep -o '<meta name="description"[^>]*>'` → 140–160 chars; GSC snippet after recrawl.

**M-2. `/work` H1 is "Showcase": no topic words on the case-study hub.**
- URL: `https://vosk.dev/work`.
- Evidence: `<h1>Showcase</h1>`, while `<title>` is "Dashboard & Automation Case Studies | Kirill Vosk". The hub links all 10 case
  studies and is the second-most-linked page; the H1 is the strongest on-page relevance signal it has.
- Fix: `src/lib/i18n/en.ts` `work.title` (line 344) is also the nav label and breadcrumb name, so add a separate
  `work.heading` (as `services.heading` did for T-07), e.g. "Power BI, Fabric and n8n case studies", and render it in
  `src/app/[locale]/work/page.tsx`; mirror the key in `ru.ts`. Owner approves the wording.
- Verify: built and live `/work` has one `<h1>` with the new text; nav still says "Showcase".

### Low

**L-1. Four post titles over 60 characters (truncated in results).** `/blog/postgres-power-bi-workflow` 76,
`/blog/one-model-two-front-doors` 68, `/blog/power-bi-time-utilization-funnel` 66,
`/blog/deliver-data-without-dashboards-or-ai` 65 (with " | Kirill Vosk"). T-08 (seoTitle) was dropped on 11-19;
if the owner reopens it, `seoTitle` in `src/lib/content.ts` + the post frontmatter is the fix. Verify: `<title>` ≤ 60.

**L-2. Short descriptions elsewhere (under 140).** `/blog` 132, `/blog/tag/sql` 123, `/blog/tag/power-bi` 128 (template
in `en.ts` blog tag `metaDescription`), `/work/ceo-digest` 124 (`description` on the `ceo-digest` entry in
`src/lib/work.ts`; `work.test.ts` allows 120–160, the spec says 140–160), posts `postgres-power-bi-workflow` 136,
`formatting-sql-for-readability` 134 (frontmatter). Hygiene only.

**L-3. Home JSON-LD `ProfessionalService` details drift from the page.** `knowsAbout` lists "Apache Superset" and omits
"Microsoft Fabric" and "n8n", which the description, H1 and /services name; `alternateName` is the page title string
"Power BI & Fabric Consultant | Kirill Vosk". Fix in `src/lib/structured-data.ts` lines 51 and 57–66: align
`knowsAbout` with spec §2.3 (Power BI, Microsoft Fabric, n8n, SQL, PostgreSQL, dbt, ETL/ELT, data modeling); drop
`alternateName` or set it to the person's name. Verify: validator.schema.org on `/`.

**L-4. Offer prices are display strings.** `/services` JSON-LD: `"priceSpecification":{"price":"$1,500",...}` and
`"price":"$2k–5k"`. schema.org `price` is a number; ranges belong in `minPrice` / `maxPrice`. Fix `tierOffer()` in
`src/lib/structured-data.ts` (215–232): parse the dictionary string into `price: 1500` or `minPrice: 2000,
maxPrice: 5000` (same values the page shows, so no drift). Same builder feeds the draft `/services/*` pages. Verify:
validator.schema.org shows no warnings on `price`.

**L-5. `/work` has no JSON-LD.** `/blog` and tag pages emit `CollectionPage` + `ItemList`; `/work` emits nothing.
Add a `CollectionPage` with an `ItemList` of the indexable showcases (`getIndexableShowcases()`) in
`src/app/[locale]/work/page.tsx` via a builder in `structured-data.ts`, plus `BreadcrumbList`. Verify: Rich Results
Test on `/work`.

**L-6. `/favicon.ico` returns 404.** The head declares `/icon` (PNG 48×48) and `/apple-icon`, which Google uses, but
many crawlers and browsers still request `/favicon.ico`. Add `src/app/favicon.ico` (Next serves it). Verify:
`curl -I https://vosk.dev/favicon.ico` → 200.

**L-7. JS weight on a hero-only home page.** `/` loads 11 scripts, 196 kB compressed (~600 kB raw), plus 4 preloaded
fonts (133 kB) and 105 kB CSS; `/work/pnl-suite` is the same 197 kB (down from 264 kB in the 11-18 checkup, S3). Lab
numbers are fine today (below), so this is a watch item: the shared chunk carries the live chat and consent code on
every page. If PSI mobile drops below 90, lazy-load the live chat widget (`src/components/livechat/`) after
interaction or idle, and preload only the font the hero uses. Verify: PSI mobile on `/` once the quota resets.

## Lab performance (headless Edge, CDP; phone = 390×844, 1.6 Mbps / 150 ms, CPU ×4)

| Page | Desktop LCP / CLS | Phone LCP / CLS | LCP element |
| --- | --- | --- | --- |
| `/` | 0.71 s / 0 | 1.42 s / 0 | hero headline `<p>` |
| `/work/pnl-suite` | 0.38 s / 0 | 1.62 s / 0 | About bullet |
| `/work/ceo-digest` | n/a | 1.37 s / 0 | About bullet |
| `/about` | 0.35 s / 0 | 1.77 s / 0 | intro paragraph |

No console exceptions. Home fits 1366×768 and 390×844 without scroll. No field (CrUX) data was reachable.

## Spec status (`.log/report/vosk-dev-seo-spec.md`)

| ID | Live state 11-28 |
| --- | --- |
| T-01 | Done (data-ga contract); not re-probed today. |
| T-02 | Done: every title ends "\| Kirill Vosk", no "· VOSK"; home title "Power BI & Fabric Consultant \| Kirill Vosk". Description length **regressed** (M-1). |
| T-03 | Rolled back by the owner (hero only); one H1 "Power BI and Microsoft Fabric consultant" holds. Not a finding. |
| T-04 | Three `/services/*` pages: 200, `noindex, follow`, self canonical, out of sitemap and nav. Still draft, as intended. |
| T-05 | Done: `/about` in nav and sitemap, absolute title; posts show `<a rel="author" href="/about">Kirill Vosk`. |
| T-06 | Fallback (no booking URL, no reply time). |
| T-07 | Done: each plan name once in `/services` HTML; H1 = `services.heading`. |
| T-08 | Dropped (owner). Leaves L-1. |
| T-09 | Footer links removed 11-22 with the footer; footer being restored now (in progress, not a finding). Nav Services menu waits on live service pages. |
| T-10 | Open, drop suggested. |
| T-11 | Done: `hasCredential` DP-600 on Person, Person on `/about` with the same `@id`. |
| T-12 | Done: `/work/online-sales-cube` `index, follow`, in sitemap. |
| T-13 | Done: `/blog/tag/js` and `/blog/tag/python` `noindex, follow`, not in sitemap. |
| T-14 | Done: per-showcase `lastmod` (all 2026-11-25), `/work` = newest of `SITE_UPDATED` and showcases (11-27). |
| T-15 | Done: no `Host:` line. |
| T-16 | Done: both descriptions ≤ 160 (154, 148). |
| I-02 | Unknown: GSC resubmission after Block 1 not recorded (H-1). |

**Regressed since the spec:** only M-1 (home/about/contact descriptions 108–117, were ~150 on 11-18). T-03 and T-09
changes are the owner's decisions.

## Passed

- `robots.txt`: `Allow: /`, `Disallow: /api/`, sitemap line, no Host, no AI-crawler blocks, `/_next/` and `/lp/` open.
- `sitemap.xml`: 27 URLs, all 200, all `index, follow`, every one self-canonical; no draft, noindexed, `/lp/*`, `/privacy` or hidden (`cash-flow-demo`) URL; lastmods per page, newest 2026-11-27, none in the future.
- Titles unique across all 38 pages fetched; descriptions unique; exactly one `<h1>` on every page.
- Canonicals absolute, apex, https, no trailing slash; home `https://vosk.dev` (sitemap `https://vosk.dev/`, same URL).
- noindex exactly where intended: `/privacy`, three `/services/*` drafts, tag pages js/python, `/lp/fab`, `/lp/ai` (no canonical, not in sitemap, not disallowed); no `X-Robots-Tag` header anywhere.
- Redirects: `http://vosk.dev/` → 308 https; `https://www.vosk.dev/*` → 308 apex, path kept; trailing slash → 308; `/ru`, `/en`, `/ru/work`, `/en/about` → 308 to the English path. `http://www.vosk.dev/` takes two hops (http→https on www, then www→apex): Vercel's own HTTPS upgrade, acceptable.
- 404s: `/this-does-not-exist`, `/blog/nope`, `/work/nope`, `/Services`, `/lp/fabric`, `/lp/ai-automation`, `/work/cash-flow-demo` (hidden on purpose) all return a real 404.
- hreflang: none emitted; correct for an English-only site whose `/ru` 308s; `<html lang="en">`, `og:locale en_US`.
- OG/Twitter: `og:title`, `og:description`, `og:image` (1200×630), `og:url`, `twitter:card summary_large_image` on every indexable page; all 20 OG image URLs return 200 `image/png` (34–52 kB); generated per post and per showcase.
- JSON-LD parses on every page: `ProfessionalService` + `Person` + `WebSite` (home), `Person` (/about), `Service` + `OfferCatalog` (/services), `ContactPage`, `CollectionPage` (blog, tags), `BlogPosting` + `BreadcrumbList` (posts, author → /about), `CreativeWork` + `BreadcrumbList` (showcases). `jobTitle` = "Power BI & Microsoft Fabric Consultant".
- No "freelance/freelancer" in any page text, title, description, OG or JSON-LD (only the Upwork profile URL in `sameAs`, which stays).
- Internal links: 33 distinct internal targets, none 404 or redirected; no orphan sitemap URL (fewest inbound: two showcases with 3 links each).
- Images: all 5 `<img>` on `/about` (client logos) have alt text and width/height; no other `<img>` on indexable pages.
- Critical content server-rendered: title, H1, body copy, links and JSON-LD present in raw HTML; Googlebot UA gets 200 and the same robots meta.
- RSS `/feed.xml` 200 with 9 items; manifest 200; HSTS set.
- `/lp/fab` description is 180 characters; it is noindexed and Ads ignores it, so no action.
