# /about redesign: gaps and mocks (2026-12-02, second round the same afternoon)

The page is built from `src/lib/about.ts` (validated with a strict Zod schema). Owner rule 12-02: mock the missing
assets, invent no facts. Each item below is either a **mock** (shipped, to replace) or **omitted** (renders nothing until
supplied). A `[bracketed]` value left in `about.ts` fails `next build` and `pnpm test`, so fill a field with the real
value or leave it out; never paste a placeholder.

## Done in the second round (12-02)

- **Photo:** the owner's selfie is the main photo (`public/images/about/kirill.webp`, 1000×1000, cropped square from
  the 1145×1374 PNG, nudged up for headroom) and the avatar (`kirill-avatar.webp`, 1000×1000) is what the hover glitch
  ends on. The originals are in `.log/report/page - about/assets/`. The mock tile is deleted.
- **JSON-LD `image` and the OG card** use the real photo (the card draws `kirill-og.jpg`, 400×400: Satori does not
  read WebP).
- **Experience timeline** left the pop-up with the client list (owner); its gaps (years, roles, one line per company)
  are no longer needed. The pop-up is now "Let's work together": four stages with comments, the timing, the tools.

## Done in the third round (12-02)

- **Subtitle and body are the owner's**, verbatim: "Microsoft Fabric & Power BI consultant, data engineer, AI agents &
  n8n automations" and seven points with bold leads (only "I ve" → "I've" fixed). The two intro paragraphs written from
  repo facts are gone.
- **Years in BI: filled, 8+** (owner, 12-02: "8+ years across industries"). `yearsInBI: "8+"` shows "8+ years in BI" in
  the pop-up's "Also" block; the Person's JSON-LD `description` is the seven points.
- **Email** moved from under the photo to under Contact now; a click copies it and a "Copied" pill fades out over 2 s.
- **YouTube** is set to the root, `https://www.youtube.com/`, for now: the pill on the avatar and "YouTube" under the
  photo link there. The Person's `sameAs` skips a bare root URL, so it stays out of the JSON-LD until the channel URL.
- **Glitch** runs 0.5 s and draws both faces cover-fitted to the whole frame (it showed a zoomed top-left piece on
  screens with a device pixel ratio above 1).

## Done in the fourth round (12-02)

- **No email on /about** (owner: "remove email from About page completely"): the address under Contact now and its
  "Copied" pill are gone (`copy-email.tsx` deleted), the profiles under the photo never had it, and the /about JSON-LD
  Person carries no `email` (the home graph's Person keeps it). /contact and /privacy still show it.
- **Glitch** runs 0.3 s each way (was 0.5 s), still cover-fitted to the whole frame.

## Mocks to replace

| Field | What is there now | What is needed |
|---|---|---|
| DP-600 badge | Spec fallback: a dark tile with "DP-600" (not a mock image) | Optional: the official Microsoft badge (SVG/PNG), as `certifications[0].badge`. |

## Omitted until supplied

| Field | Needed |
|---|---|
| YouTube channel URL | `siteConfig.social.youtube` in `src/lib/site.ts` is the root `https://www.youtube.com/` (owner, 12-02, round 3). Replace it with the channel URL: the avatar pill and "YouTube" under the photo follow, and the URL enters the Person's `sameAs`. |
| `languages` | e.g. ["English", "Russian"]. |
| `certifications[0].issued` | DP-600 issue date (YYYY-MM-DD), for `dateCreated` in the JSON-LD. |
| Other certifications | Name, code, issuer, verify URL (and badge) for each. The page fits up to 8; more open the pop-up. |
| More client logos | Name, logo file (SVG preferred) and optional link. Every logo shows on the page (no "+N more" since the pop-up lost its client list); past 8 they wrap to a second row and the page tightens its spacing on short windows. |

## Decisions taken, to confirm

| Item | What the page does | Why |
|---|---|---|
| Pop-up stage comments | Process copy under the owner's four stages | They promise nothing beyond the site's existing lines (free first consultation, fixed scope or monthly hours, documentation and handover). The timing figures are the owner's. |
| Pop-up hash | Still `#experience` after the rename | Shared links keep working; the GA `modal_open` content id stays `experience`. |
| Client order and names | X5 Group, Realweb, ISS Global Forwarding, eapteka, Citilink (owner, 12-02) in `siteConfig.clients` | The names came from the owner on 11-27. eapteka's and Citilink's wordmarks were redrawn in Latin letters (Citilink's Cyrillic tagline dropped); the owner should eyeball both. |
| Client links | Each logo opens the company's site in a new tab | As on the old page (owner, 11-27). |
| Service links | "Power BI & Fabric reports", "n8n automations", "AI chats over your data" go to `/work`; "Data engineering" to `/services` | /work has no kind filter yet. |
| Contacts | LinkedIn, GitHub, YouTube under the photo; no email on the page | Owner, 12-02 (round 4). |
| Upwork | Off the page and out of the Person's `sameAs` | Spec §10. `siteConfig.social.upwork` is unused. |
| Availability | The hero no longer says "Available for new projects" (owner, 12-02); the footer keeps "Available" | `about.available` / `availableLabel` were removed with it. |
