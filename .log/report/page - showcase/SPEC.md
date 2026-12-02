# Showcase item page — build spec

Route: `/work/{slug}` · One template for every showcase item · Language: English

## 1. Goal

The page must fit **one desktop screen** (1440×900 reference viewport, no vertical scroll when no pop-up is open) and drive one action: **Contact now**.
Everything long (the live report, workflow diagram, chat demo, full case study) opens in a **pop-up** instead of extending the page.

Primary action: `Contact now` → `/contact` (keep the item slug as a query param or hidden field so the enquiry says which demo they came from, e.g. `/contact?from=pnl-suite`).

## 2. Item kinds

| `kind` | Chip label | Small media (right column) | Media pop-up | Secondary button |
|---|---|---|---|---|
| `powerbi` | Power BI | Report screenshot | Interactive Power BI report (iframe) | Ask AI (if `aiChat`) |
| `web-report` | Web report | Report screenshot | Interactive web report (iframe) | Ask AI (if `aiChat`) |
| `automation` | n8n automation (+ AI chat) | Workflow thumbnail | Workflow diagram | Try the chat (if `aiChat`) |

Every kind also has the **Case study** pop-up.

## 3. Page layout (desktop ≥ 1024 px)

```
┌──────────────────────────────────────────────────────────────┐
│ Site header (existing component)              [Message]      │ 64px
├──────────────────────────────────────────────────────────────┤
│ ← Showcase | Home › Showcase › {Kind plural} › {Title}       │ breadcrumb
│                                                              │
│ ┌ LEFT (flex 999 1 560px) ──────────┐ ┌ RIGHT (1 1 400px,   │
│ │ chips: kind · industry · demo     │ │  max 480px) ────────┐│
│ │ H1 title (44px)                   │ │ [ small screenshot  ]││
│ │ lede (18px, ≤ 2 lines)            │ │ [ ▶ Open interactive]││ 16:9
│ │ ✓ bullet 1                        │ │ [   report          ]││
│ │ ✓ bullet 2   (3 bullets max)      │ │                      ││
│ │ ✓ bullet 3                        │ │ AT A GLANCE          ││
│ │ [Contact now →] [Ask AI] Read the │ │ Format ........ value││
│ │   full case study                 │ │ Client ........ value││
│ │ ● Available · Free first call ·   │ │ Stack ......... value││
│ │   See pricing →                   │ │ Time to build . value││
│ └───────────────────────────────────┘ │ Similar project value││
│                                       └──────────────────────┘│
├──────────────────────────────────────────────────────────────┤
│ ① Open the report ② Ask AI ③ Contact me   More: A · B · All →│ bottom strip
├──────────────────────────────────────────────────────────────┤
│ © VOSK 2026 · Synthetic data, “today” = …        Privacy     │ slim footer
└──────────────────────────────────────────────────────────────┘
```

- Page root: `min-height: 100vh; display: flex; flex-direction: column`. `main` is `flex: 1`; the bottom strip uses `margin-top: auto` so it sits at the bottom of the viewport.
- Container: `max-width: 1280px`, horizontal padding 32px (16px under 640px).
- Column gap 48px. Vertical gaps: 18px inside the left column, 16px inside the right.
- The screenshot launcher is the **only** media on the page. There is no gallery and no full-width viewer.
- The Contact now button is the only orange (accent) element on the page. Everything else is neutral.

### Element details

- **Breadcrumb**: first a bold "← Showcase" back link (to `/work`, keeping filters/page if the user came from a filtered list), then a vertical divider, then the crumbs. The last crumb is plain text. The kind crumb links to `/work?kind={kind}`.
- **Chips**: the first chip (kind) is dark filled (`--c-text` bg, `--c-bg` text) with a small icon; the others are outlined. Max 4 chips. The "Demo on synthetic data" chip shows when `syntheticData` is true.
- **Bullets**: exactly the 3 items of `about[]`, ≤ 2 lines each at 640px wide. Bold allowed (`**tech**` in content → `<b>`).
- **CTA row**:
  1. `Contact now` — primary: accent bg, **dark text** (#1c1917; white on orange fails contrast), 52px tall, arrow icon.
  2. `Ask AI` / `Try the chat` — outlined dark, 52px, sparkle icon. Only if `aiChat` exists.
  3. `Read the full case study` — text button, link colour, underlined. Opens the Case study pop-up.
- **Trust line** (14px): green dot "Available for new projects" (bound to a global site setting, hide when false) · "Free first call" · "See pricing →" (`/services`).
- **Screenshot launcher**: a `<button>` wrapping a real `<img>` (16:9, `object-fit: cover`, with `width`/`height` attributes, `loading="eager"`, `fetchpriority="high"`, because it is the LCP element). Top-left overlay pill: "{Kind} · {n} pages". Centred overlay pill (dark): "▶ Open interactive report" (automation: "View the workflow", pill placed bottom-centre). `aria-label` describes the action.
- **At a glance**: a card with `<h2>` "AT A GLANCE" (13px uppercase, letter-spacing .08em, muted) and 5 rows (label left, muted / value right, semibold), dividers between rows. Rows come from `glance[]`; render only those present, max 6.
- **Bottom strip**: left, the `tryIt[]` steps as an ordered list with 24px numbered dark circles, inline; right, "More:" plus 2 related items (same kind first) plus "All →".
- **Footer**: slim one-line version on this template (copyright, data note when synthetic, Privacy). The cookie banner must not cover the CTA row. Use a compact bottom-left toast at ≤ 400px wide.

## 4. Pop-ups

There are four dialogs, all built from one `Modal` component.

| id / hash | Trigger | Size | Contents |
|---|---|---|---|
| `#report` | Screenshot launcher, bottom-strip step 1 | max-w 1240px | Header: green dot, title, "Live {kind} report · synthetic data", page tabs, open-in-new-tab, close. Body: 16:9 iframe (`max-height: calc(100vh - 190px)`). Footer: data note · "Want this for your data?" + Contact now. |
| `#workflow` | Workflow launcher (automation) | max-w 1180px | Header: title, "Open in n8n ↗", close. Body: 5 step cards in a row (wraps), joined by arrows; the AI step has a dark border and the final step an accent border. Optionally the real n8n canvas screenshot below. Footer: "Try the chat →" (switches dialog) + Contact now. |
| `#chat` | Ask AI / Try the chat | max-w 560px | Header: sparkle, "Ask AI · live demo", "today" note, close. Body: messages + 3 suggestion chips. Input + Send. Footer band (warm): limits text + "Want this? Contact me →". |
| `#case-study` | "Read the full case study" | max-w 820px, warm bg | Sticky header: "Case study: {title}", close. Scrolling body: H2 sections (see §6) + author line. Sticky footer (warm): "Want this for your data?" + See pricing + Contact now. |

Every dialog has a **Contact now** in its footer, so the primary action is never more than one click away.

### Behaviour (all dialogs)

- Use native `<dialog>` with `showModal()` (or an accessible equivalent). Overlay: `rgba(28,25,23,.62)`, 24px inset, radius 16px.
- Opening: focus moves into the dialog (close button or first tab), the background is inert, and body scroll is locked.
- Close via the ✕ button, Esc, a click on the overlay, or browser Back. On close, focus returns to the trigger.
- **URL sync**: opening pushes `#report` / `#workflow` / `#chat` / `#case-study` via `history.pushState`; Back closes the dialog. Loading a URL with a hash opens that dialog (deep links you can share).
- Only one dialog is open at a time. "Try the chat →" inside the workflow dialog replaces it with the chat dialog.
- Report tabs: `role="tablist"`. Switching a tab changes the embedded page (Power BI: `pageName` param or `report.setPage()` via powerbi-client; web report: its own route or param). Remember the active tab while the dialog stays open.

### Performance

- **The iframe is created only when `#report` opens** (not in the initial HTML, and not with `loading="lazy"` on page load). After closing, keep it mounted so reopening is instant.
- Chat widget JS is loaded on first open of `#chat` (dynamic import).
- The workflow and case-study dialogs are plain HTML, rendered on the server.

## 5. Responsive

| Breakpoint | Behaviour |
|---|---|
| ≥ 1024px | Two columns as drawn. Target: no scroll at ≥ 1280×800. Shorter viewports may scroll a little. |
| 640–1023px | One column. Order: chips → H1 → lede → **screenshot launcher** → CTA row → bullets → At a glance → bottom strip. |
| < 640px | Same order. H1 32px, lede 17px. CTA buttons full width, stacked (Contact now first). The breadcrumb shows only "← Showcase". Dialogs are full-screen (no inset, no radius) with a sticky header and footer. In `#report` on phones, show a notice above the iframe: "Best on a larger screen" + "Open in new tab". |

## 6. Case study content (inside `#case-study`)

Rendered on the server inside the dialog, so it is in the initial HTML (SEO). Section order, with an `<h2>` each (they are the page's H2s; the dialog title is not an H2 competitor, so make it a `<p>` or an aria-labelled heading):

1. The challenge (`caseStudy.challenge`)
2. How it's built: a row of stack chips joined by arrows (`caseStudy.pipeline[]`; the item's kind chip is dark), then `caseStudy.howBuilt`
3. Results: up to 3 stat tiles (`caseStudy.results[]`; value 28px bold, tabular nums; label 14px)
4. Questions: `<details>` accordion (`faq[]`), also used for FAQPage JSON-LD
5. Author line: avatar initials or photo, "Built by Kirill Vosk" (link `/about`) · DP-600

## 7. Empty and missing data

- No `aiChat` → hide the Ask AI button, the `#chat` dialog and the chat step in Try it.
- No `media.screenshot` → show a neutral 16:9 placeholder with the kind icon. Never break the layout.
- Missing glance rows → skip them; never print "undefined" or empty values.
- Fewer than 2 related items of the same kind → fill with the newest items of other kinds.
- Any `[bracketed]` placeholder text in content → **fail the build in production** (lint step) so placeholders never ship.

## 8. Accessibility

- One `<h1>` per page. Landmarks: header, nav (main, breadcrumb, related), main, footer.
- All triggers are `<button>`s; links go somewhere. Icon-only buttons have an `aria-label`.
- Tap targets ≥ 44px. Visible focus ring: 3px `--c-link`, offset 2px.
- Text contrast ≥ 4.5:1 (the token pairs in `tokens.css` pass on `--c-bg`).
- Dialogs: `aria-modal`, `aria-labelledby`. The iframe has a `title` ("Interactive {title} report").
- Respect `prefers-reduced-motion` (no scale/slide; fade ≤ 150ms is fine).

## 9. SEO

**Head**

- `<title>`: `{title} — {kindLabel} demo | Kirill Vosk` (≤ 60 chars; fall back to `{title} | Kirill Vosk`)
- `meta description`: `seo.description` (140–160 chars; defaults to the lede)
- `link rel=canonical`: `https://vosk.dev/work/{slug}` (no hash, no params)
- Open Graph: `og:type=article`, `og:title`, `og:description`, `og:image` = `media.ogImage` (1200×630), `og:url`; `twitter:card=summary_large_image`
- JSON-LD (see `seo/`): `Article` with `author` → the Person `@id` `https://vosk.dev/about#kirill`; `BreadcrumbList`; `FAQPage` from `faq[]`

**Body**

- Pop-up content is in the initial server-rendered HTML (hidden `<dialog>`s), never fetched on click.
- The screenshot is a real `<img>` with a descriptive `alt` (`media.screenshotAlt`).
- Internal links: breadcrumb, kind crumb `/work?kind=…`, related items, pricing, about, contact.
- Hash URLs (`#report` etc.) must not create duplicate URLs: the canonical stays without a hash.
- `sitemap.xml` includes every `/work/{slug}` with `lastmod` = `updatedAt`.

## 10. Analytics

Only after cookie consent (reuse the site's existing consent logic). Events:

| Event | Params |
|---|---|
| `contact_click` | `slug`, `location`: `hero` \| `report_modal` \| `workflow_modal` \| `chat_modal` \| `case_study_modal` |
| `pricing_click` | `slug`, `location` |
| `modal_open` | `slug`, `modal`: `report` \| `workflow` \| `chat` \| `case_study`, `trigger` |
| `report_tab` | `slug`, `tab` |
| `chat_message` | `slug` (no message text) |

## 11. Acceptance criteria

- [ ] At 1440×900 and 1280×800 the closed page has no vertical scroll; Contact now, the screenshot launcher and At a glance are all visible.
- [ ] Contact now is the only accent-coloured element outside dialogs and has dark text.
- [ ] Each dialog opens, closes (✕, Esc, overlay, Back), traps focus and returns focus to its trigger.
- [ ] `/work/{slug}#report` (and the other hashes) opens the right dialog on load.
- [ ] No iframe request until `#report` opens (check the network panel).
- [ ] View-source contains the case-study H2s, FAQ text and all 3 JSON-LD blocks.
- [ ] One `<h1>`; title ≤ 60 chars; description 140–160 chars; canonical without a hash.
- [ ] Layout order matches §5 at 375px, 768px and 1440px. Dialogs are full-screen below 640px.
- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95, SEO 100. CLS < 0.05 (the screenshot has fixed dimensions).
- [ ] Items without `aiChat` or `screenshot` render with no gaps or empty labels.
- [ ] Build fails if any `[bracketed]` placeholder remains in production content.
- [ ] Analytics events fire only after consent.
