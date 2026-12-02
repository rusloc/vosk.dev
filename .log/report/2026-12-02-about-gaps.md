# /about redesign: gaps and mocks (2026-12-02)

The page is built from `src/lib/about.ts` (validated with a strict Zod schema). Owner rule 12-02: mock the missing
assets, invent no facts. Each item below is either a **mock** (shipped, to replace) or **omitted** (renders nothing until
supplied). A `[bracketed]` value left in `about.ts` fails `next build` and `pnpm test`, so fill a field with the real
value or leave it out; never paste a placeholder.

## Mocks to replace

| Field | What is there now | What is needed |
|---|---|---|
| `photo.src` | `public/images/about/kirill-photo-mock.webp`: a 600×600 "KV" monogram tile in the page colours (no face) | The real photo: square, WebP or AVIF, at least 600×600 (1200×1200 is better for retina). Drop it in `public/images/about/`, point `photo.src` at it, delete the mock. The JSON-LD adds `image` by itself once the path no longer contains `mock`. |
| OG image (`src/app/[locale]/about/opengraph-image.tsx`) | Generated card: name, role, site host and the same monogram tile | Spec §10 wants the photo cropped to 1200×630 with name and role. Once the photo exists, draw it in this route (PNG/JPEG source; Satori does not read WebP) or supply a ready 1200×630 PNG. |
| DP-600 badge | Spec fallback: a dark tile with "DP-600" (not a mock image) | Optional: the official Microsoft badge (SVG/PNG), as `certifications[0].badge`. |

## Omitted until supplied

| Field | Needed |
|---|---|
| `experience[].years` | Years for each entry (VOSK, X5 Group, eapteka, ISS Global Forwarding, Citilink, Realweb), e.g. "2023 – now". |
| `experience[].role` | Role at each company (only "Independent consultant · VOSK" is known). |
| `experience[].line` | One line per entry: what you built and for whom, ideally with a number; and for VOSK, e.g. "clients in N countries". |
| `howWeWork[2].text` | "Build and review": how often you demo progress (e.g. "A demo every week."). The step shows its title only for now. |
| `yearsInBI` | "N+" years in BI. The pop-up's "Also" block is hidden until this or `languages` is set. |
| `languages` | e.g. ["English", "Russian"]. |
| `certifications[0].issued` | DP-600 issue date (YYYY-MM-DD), for `dateCreated` in the JSON-LD. |
| Other certifications | Name, code, issuer, verify URL (and badge) for each. The page fits up to 8; more open the pop-up. |
| More client logos | Name, logo file (SVG preferred) and optional link. The page fits 16; more show "+N more". |

## Decisions taken, to confirm

| Item | What the page does | Why |
|---|---|---|
| Client names | From `siteConfig.clients`: "eapteka" and "ISS Global Forwarding" (the bundle says "eApteka" and "Integrated Service Solutions") | The site's names came from the owner on 11-27 with the logos and URLs. Rename in `src/lib/site.ts` if the bundle is right; the logo alt text, the pop-up list and the page follow. |
| Client links | Each logo opens the company's site in a new tab | As on the old page (owner, 11-27). Spec §4 allows `href`; set none to make them plain list items. |
| Service links | "Power BI & Fabric reports", "n8n automations", "AI chats over your data" → `/work`; "Data engineering" → `/services` | Spec wants `/work?kind=…`; /work has no kind filter, and a filter was out of scope. Switch the `href`s in `about.ts` when one exists (the `kind` values are already there for analytics). |
| LinkedIn / GitHub | `https://www.linkedin.com/in/kirill-vosk/`, `https://github.com/rusloc` | The URLs already on the site (`siteConfig.social`). |
| DP-600 verify link | `siteConfig.dp600Url` (Microsoft Learn share link) | The link already on the site; also in `sameAs` per spec §10. |
| Upwork | Off the page and out of the Person's `sameAs` | Spec §10: only if you still want it associated. `siteConfig.social.upwork` is now unused. |
| Availability flag | `about.available` (true) and `about.availableLabel` ("Available for new projects") in `lib/about.ts`; the footer shows the short "Available" from the dictionary (owner, 12-02) | Spec wants a site-wide flag; the showcase pages want the same line. A shared `siteConfig.available` would serve the hero, the showcase trust line and the footer. |
