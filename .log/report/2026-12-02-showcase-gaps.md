# Showcase item page — gaps and mocks (2026-12-02)

The redesigned `/work/{slug}` page (handoff `.log/report/page - showcase/`) ships without the facts below. Each field
is **left out** (the page renders cleanly without it, SPEC §7) or carries a **mock** asset. Nothing was invented.
Page copy lives in `src/lib/showcase-pages.ts` (keyed by slug); entry copy in `src/lib/work.ts`. Any `[bracketed]`
text in either fails `next build` and `pnpm test`.

## Mock assets (replace with real files, then set `screenshot` in `showcase-pages.ts`)

| File | Used by | Needed |
|---|---|---|
| `public/images/work/mock-report.svg` | every report item (pnl-suite, cash-flow-demo, freight-sales-report, executive-dashboard, online-sales-report, marketing-acquisition-dashboard, mining-time-utilization, finance-pl-overview, online-sales-cube) | a 16:9 screenshot per report, ≥ 960×540 (webp), + `alt`, + `pages` (number of report pages for the "Power BI · N pages" pill) |
| `public/images/work/mock-workflow.svg` | ceo-digest, inbox-to-sheet-ai, invoice-pdf-parser | a 16:9 n8n canvas screenshot per workflow + `alt` |
| `public/images/work/mock-agent.svg` | supplier-inbox | a 16:9 screenshot of the agent run + `alt` |

OG images: no mock needed. Each page keeps its generated 1200×630 card (`/work/{slug}/opengraph-image`). Supply
`og.png` files only if you want designed cards instead.

## Fields per item (all items)

| Field | What's needed |
|---|---|
| `caseStudy.challenge` | 2–4 sentences: what hurt before. Without it the case study has no "The challenge" section. |
| `caseStudy.results` | up to 3 tiles (value + label), e.g. hours saved, days to first version. Only pnl-suite (63 known answers) and ceo-digest (1–2 min to the emailed report) have one. |
| `caseStudy.howBuilt` | 1–2 sentences on the model / pipeline. Only pnl-suite and ceo-digest have it (from the fixtures, brackets dropped). |
| `glance` "Time to build" | e.g. "3 weeks", for every item. |
| `glance` "Similar project" | **removed 12-02 (round 4)**: pnl-suite's $2,000–$12,000 (from the fixture) is replaced by the "Estimated cost & delivery" row below. |
| `size` → "Cost" and "Speed" | **added 12-02 (round 4) as one "Estimated cost & delivery" row, split into two rows "Cost" and "Speed" in round 5; prices owner-set 12-02** ("Small solution starting 500 USD; medium 1200 USD; large starting 2000 USD; AI/n8n automations starting 300 USD"), kept as `PRICE` in `showcase-pages.ts`. Delivery = the owner's terms by size. Automations (`platform: "automation"`): from $300 whatever the size, delivery by size: inbox-to-sheet-ai (small, from 6 hours), invoice-pdf-parser (medium, from 3 business days), ceo-digest (large, from 1 business week). Reports and the agent by size: medium from $1,200 · from 3 business days: cash-flow-demo, freight-sales-report, online-sales-cube, finance-pl-overview (hidden); large from $2,000 · from 1 business week: pnl-suite, executive-dashboard, online-sales-report, marketing-acquisition-dashboard, mining-time-utilization, supplier-inbox (hidden; platform `agent`, so priced by size, not as an automation: owner to say if it should be $300). No item is "small" outside the automations, so "from $500" shows nowhere yet. Size picks still for the owner to confirm. ~~**Mismatch, owner's call:** /services still publishes Short $2k–5k, Mid $5k–12k, Long $10k–25k (and Urgent $300+), and the showcase FAQ answer "What does a … cost?" (`COST` in `showcase-pages.ts`) still says "$2,000–$25,000, or monthly support from $1,500". Neither was changed.~~ **Resolved 12-02 (owner's pricing rule):** one source, `src/lib/pricing.ts` ($40/h basis). /services projects now Small from $500 / Medium from $1,200 / Large from $2,000, a new "AI & n8n automation" card from $300, monthly support $1,600 / $2,300 / $2,900; the FAQ answer is generated from the source; a drift test fails on any typed price. Table: `.log/report/2026-12-02-pricing-source.md`. |
| `#case-study` pop-up | **no trigger since 12-02 (round 4)**: "Read the full case study" is gone, "See pricing" took its place (a text link "See pricing ›" since round 5). The dialog stays server-rendered (closed) so its text stays in the HTML for search, and a `#case-study` link still opens it. Owner: keep it this way, or move the text onto the page / drop it? |
| FAQ "Can you build this on my data?" | the answer is "Yes. The first call is free." The fixture's "[Which sources you connect.]" was dropped: add the sources if you want them said. |
| `publishedAt` / `updatedAt` | the page uses the existing `published` / `updated` in `work.ts`; every `updated` moved to 2026-12-02 for the redesign. The fixtures' dates were placeholders. |

## Item-specific

| Slug | Field | What's needed |
|---|---|---|
| pnl-suite | Power BI flavour (`powerBi.embedUrl` + `href` in `work.ts`) | the fixture says kind `powerbi`, but `work.ts` has no Power BI link for this report, so it is a **web report** item today (Format "Web report", no switch). Add the publish-to-web URL to make it a two-format item. |
| pnl-suite | `reportPages` | the 4 Power BI page names (`pageName` keys) for the tabs P&L statement / Variances / Bridges / Profitability. Tabs render only for a Power BI report with keys. |
| every Power BI item | `reportPages` | page labels + `pageName` keys, if you want page tabs in the `#report` dialog. |
| ceo-digest | FAQ "Does my data leave my servers?" | your answer (self-hosted n8n, which LLM, what is sent). Left out. |
| ceo-digest | "Open in n8n" | not built: CLAUDE.md says the n8n server is never linked from the site. The dialog shows the step cards and the live canvas instead. |
| ceo-digest | chat suggestions | the fixture's three chips ("Cash on hand this week?" …) were not used: the chat keeps its existing, tested `CEO_DIGEST_SUGGESTIONS`. Swap them in `components/chat/ask-ai.tsx` if you prefer the fixture's. |
| inbox-to-sheet-ai, invoice-pdf-parser | workflow step cards | drafted from the exported n8n nodes and the existing copy; check the wording. |
| supplier-inbox | everything | DRAFT copy, as before (hidden until `SUPPLIER_INBOX_ENABLED=1`). |

## Site-level

| Item | Status |
|---|---|
| `/work?kind=…` filter | not built (owner: don't). The kind crumb ("Power BI reports", "Automations & AI" …) is plain text, and the breadcrumb JSON-LD has 3 levels (Home › Showcase › title) so no crumb points at the same URL as another. Link it once the filter exists. |
| Back link keeping filters / page | `/work` has no filters; the back link goes to `/work`. |
| "Available for new projects" | always shown (the footer's line); there is no site setting to switch it off yet. |
| Booking link | `siteConfig.bookingUrl` is empty, so "Free first call" is text, not a link. |
| Dark theme | the site has no dark mode today; `page-tokens.css` has a `[data-theme="dark"]` block ready for a toggle. |
| `#report` "Fullscreen" | **added 12-02 (round 5)**: the Fullscreen API on the report's stage (frame + a slim bar with the title and "Exit fullscreen"), Power BI and web report alike; Escape, the button or closing the dialog end it. Not drawn where element fullscreen is not offered (`document.fullscreenEnabled` false: iPhone Safari), where the pop-up already fills the screen under 640 px. New click event `report_fullscreen` (id = slug, type = format) reaches GA through the existing `data-ga` trigger; register it as a key event only if wanted. |
