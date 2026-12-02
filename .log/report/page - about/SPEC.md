# About page — build spec

Route: `/about` · Language: English · Style: sparse, minimal, lots of white space

## 1. Goal

The whole page fits **one 16:9 screen** (1440×810 reference viewport, no vertical scroll when the pop-up is closed) and drives one action: **Contact now** (`/contact?from=about`).
Experience, way of working and the tool list live in one **pop-up** instead of extending the page.

Minimal rules: no filled cards on the page; sections are separated only by 1px hairlines (`--c-border`); the accent colour (orange) is used **only** on the Contact now button.

## 2. Layout (desktop ≥ 1024px)

```
┌──────────────────────────────────────────────────────────────┐
│ VOSK         Home Showcase Blog Services [About] Contact [Msg]│  header, no bottom border
│                                                              │
│  ● Available for new projects                  ┌──────────┐  │
│  Kirill Vosk                         (60px)    │          │  │
│  Power BI & Microsoft Fabric consultant,       │  PHOTO   │  │  300×300,
│  data engineer                       (24px)    │  glitch  │  │  radius 24
│  Intro, ≤ 2 lines                    (18px)    │ on hover │  │
│  Power BI & Fabric reports  Data engineering   └──────────┘  │
│  n8n automations  AI chats over your data   (service links)  │
│  [Contact now →]   Experience & how I work ›                 │
│  vosk.dev@gmail.com   LinkedIn   GitHub                      │
│ ──────────────────────────────────────────────────────────── │
│  CLIENTS        [logo][logo][logo][logo][logo][logo][logo][…]│  8 per row, ≤ 2 rows
│ ──────────────────────────────────────────────────────────── │
│  CERTIFICATIONS [badge] Name      [badge] Name   [badge] …   │  4 per row, ≤ 2 rows
│                 Issuer · verify ↗                            │
│                                                              │
│  © VOSK 2026                                       Privacy   │
└──────────────────────────────────────────────────────────────┘
```

- Container `max-width: 1200px`, padding 32px. `main` padding-top 40px, vertical gap 40px between hero / Clients / Certifications.
- **Hero**: flex row, gap 64px, `align-items: center`. Text column `max-width: 680px`; photo `flex: 0 1 300px`, square.
- **Section rows** (Clients, Certifications): `border-top: 1px solid var(--c-border)`, padding-top 24px. A label column of 160px (13px, uppercase, letter-spacing .08em, `--c-text-muted`), then a content grid.
- **Order is fixed**: hero → Clients → Certifications.
- Footer: one quiet line (© and Privacy). No cookie banner over the hero: use a compact bottom-left toast.

## 3. Hero details

| Element | Spec |
|---|---|
| Availability | Plain text with an 8px green dot, 14px/500, `--c-success-text`. Bound to a site-wide flag; hidden when false. No pill. |
| H1 | `Kirill Vosk` 60px/700, letter-spacing -0.03em. The role is a `<span>` **inside the H1** on its own line: 24px/500, `--c-text-3`. |
| Intro | One sentence, 18px, `--c-text-2`, ≤ 2 lines at 680px. |
| Service links | 4 text links, 15px, dark text with a sand underline (`text-decoration-color: --c-border-strong`, offset 5px). Each goes to `/work?kind=…`. |
| CTA row | `Contact now` primary (accent bg, **dark text**, 52px, arrow icon) + `Experience & how I work ›` text button (opens the pop-up). Nothing else. |
| Contacts | Email, LinkedIn, GitHub as 14px muted text links. **No Upwork. No location tag.** |

## 4. Clients

- Logo wall: `grid-template-columns: repeat(8, minmax(0,1fr))`, gap 20px 24px, each cell 40px tall, logos centred.
- Logos: `<img>` (SVG preferred), `max-height: 28px; max-width: 100%`, `alt` = company name. Shown **greyscale** at 70% opacity; full colour and opacity on hover/focus (150ms; none under reduced motion).
- Capacity: **up to 16** (2 rows) on the page. With more than 16, show the first 15 and a 16th cell "+N more" that opens the pop-up at `#experience-clients`.
- Order: as listed in `about.json` (put the most recognisable first).
- A logo is a link only if `href` is set (e.g. to a related case study); otherwise a plain list item.

## 5. Certifications

- Grid `repeat(4, minmax(0,1fr))`, gap 20px 24px. Each item: a 48px badge image (radius 12) + two lines: name 14px/600 and "{issuer} · verify ↗" 13px muted.
- The whole item is a link to `verifyUrl` (`target="_blank" rel="noopener"`), aria-label "Verify {name} on {issuer}".
- Capacity: **up to 8** (2 rows). With more than 8, show 7 and a "+N more" item that opens the pop-up at `#experience-certifications`.
- Badge: the official badge image if you have one; otherwise a dark tile with the exam code (e.g. "DP-600"), as in the mockup.

## 6. Photo glitch

Reference implementation: `src/photo-glitch.ts` (vanilla TS, ~150 lines; wrap it in a component for the site's framework).

- Base: a real `<img>` (square, ≥ 600×600 source, WebP/AVIF, `width`/`height` set, `alt="Kirill Vosk, Power BI and Microsoft Fabric consultant"`, `fetchpriority="high"`). The glitch is a `<canvas>` overlay with `aria-hidden="true"` and `pointer-events: none`.
- Trigger: `pointerenter` on desktop. It plays **once**, about 450ms, and re-arms only after `pointerleave`. On touch devices (`hover: none`) it plays once when the photo first scrolls into view.
- Frames (55ms each): pixelation block size 32 → 24 → 16 → 12 → 8 → 6 → 4 → off (clean photo). On each frame, also:
  - 2–3 horizontal strips (4–16% tall) shifted sideways by up to ±45px × intensity;
  - colour split: orange (`--c-accent`) and indigo (`--c-link`) tinted copies offset ±(14px × intensity), blended with `multiply` at about 35% opacity.
  - Intensity falls from 1 to 0 over the frames.
- Cursor: `crosshair` over the photo.
- `prefers-reduced-motion: reduce` → no effect at all.
- Must not cause layout shift. The canvas is absolutely positioned and sized to the image box × `devicePixelRatio`.

## 7. Experience pop-up (`#experience`)

A single dialog, max-width 960px, warm background (`--c-bg`). It has the same behaviour as the Showcase pop-ups: native `<dialog>`, Esc / ✕ / overlay / Back to close, focus trap, focus returns to the trigger, and the URL hash is synced (`#experience`, `#experience-clients`, `#experience-certifications` scroll to that section). Contents are **rendered on the server** (in the initial HTML).

- Sticky header: "Experience & how I work" + ✕.
- Body, two columns (stacked under 760px):
  - **Experience** (left, wide): a timeline list. Each entry: years (104px column, 13px muted) | role · company (600) + one line with a number.
  - **How we'd work** (right): 4 numbered steps. **Tools**: one line of names joined by " · ". **Also**: years in BI · languages.
  - **All clients** and **All certifications**: full lists, shown only when there are more than fit on the page.
- Sticky footer: "The first consultation is free." + Contact now.
- Section headings: H2s styled as small uppercase labels.

## 8. Responsive

| Width | Behaviour |
|---|---|
| ≥ 1024px | As drawn. Target no scroll at ≥ 1280×720. |
| 640–1023px | The photo moves **above** the text (`flex-wrap: wrap-reverse`), at 220px. Clients grid 4 columns; certifications 2 columns; the label column sits above its grid. |
| < 640px | H1 40px, role 20px. The photo is 160px, left-aligned. Contact now is full width. Clients 3 columns; certifications 1 column. The dialog is full-screen. |

## 9. Accessibility

- One H1 (name + role). Section headings are real `<h2>`s (visually small labels).
- The logo wall and certifications are `<ul>` lists. Every logo has an `alt`, so a screen reader announces "X5 Group", not "logo".
- Focus ring: 3px `--c-link`, offset 2px. Tap targets ≥ 44px (the 14px contact links need padding to reach 44px height).
- Contrast: all token text pairs pass 4.5:1 on `--c-bg`. Logo greyscale at 70% is decorative-only; the name is in the alt text.

## 10. SEO

- `<title>`: `Kirill Vosk — Power BI & Microsoft Fabric Consultant | VOSK`
- `meta description` (≈155 chars): "Power BI, Microsoft Fabric and data engineering consultant (DP-600). Reports, data models, pipelines, n8n automations and AI chats built on your data."
- Canonical `https://vosk.dev/about`. `og:type=profile`, og:image = the photo cropped to 1200×630 with name and role.
- JSON-LD: `seo/jsonld-profile.json` (ProfilePage → Person). The Person `@id` **must** be `https://vosk.dev/about#kirill`, the same id the Showcase case studies use as author. Every certification goes into `hasCredential`. Clients need no structured data.
- The pop-up content is in the initial HTML (hidden dialog), so experience text is indexed.
- Drop Upwork from visible links; `sameAs` lists LinkedIn, GitHub and the Microsoft Learn credential (add Upwork there only if you still want it associated).

## 11. Analytics (after consent)

`contact_click {location: "about_hero" | "about_modal"}`, `modal_open {modal: "experience", trigger}`, `cert_verify_click {code}`, `service_link_click {kind}`, `photo_glitch {}` (once per session, to see if anyone finds it).

## 12. Acceptance criteria

- [ ] At 1440×810 and 1280×720 the page has no vertical scroll with 8 clients + 4 certifications, and still none with 16 + 8.
- [ ] Section order: hero → Clients → Certifications. There is no location tag and no Upwork link.
- [ ] Orange appears only on Contact now (page and pop-up); its text is dark.
- [ ] Hovering the photo plays the glitch once (~450ms) and ends on the clean photo; it doesn't play again until the pointer leaves and re-enters; it never plays with reduced motion; CLS stays 0.
- [ ] On touch, the glitch plays once when the photo scrolls into view.
- [ ] With more than 16 clients or 8 certifications, "+N more" appears and opens the pop-up at the right section.
- [ ] The pop-up opens/closes with ✕, Esc, overlay and Back; `/about#experience` opens it on load; focus is trapped and returned to the trigger.
- [ ] View-source contains the experience entries and the ProfilePage JSON-LD; the Person `@id` matches the Showcase pages.
- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95, SEO 100.
- [ ] The build fails if `[bracketed]` placeholders remain in production content.
