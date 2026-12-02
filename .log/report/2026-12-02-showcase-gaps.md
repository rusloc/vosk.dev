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
| `glance` "Similar project" | a price range. Only pnl-suite has one ($2,000–$12,000, from the fixture). |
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
