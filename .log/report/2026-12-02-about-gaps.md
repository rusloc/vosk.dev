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

## Mocks to replace

| Field | What is there now | What is needed |
|---|---|---|
| DP-600 badge | Spec fallback: a dark tile with "DP-600" (not a mock image) | Optional: the official Microsoft badge (SVG/PNG), as `certifications[0].badge`. |

## Omitted until supplied

| Field | Needed |
|---|---|
| YouTube channel | `siteConfig.social.youtube` in `src/lib/site.ts` is `""`. Set the channel URL and three things appear: the "YouTube" link on the avatar, "YouTube" under the photo, and the URL in the Person's `sameAs`. |
| `yearsInBI` | "N+" years in BI. The pop-up's "Also" block is hidden until this or `languages` is set. |
| `languages` | e.g. ["English", "Russian"]. |
| `certifications[0].issued` | DP-600 issue date (YYYY-MM-DD), for `dateCreated` in the JSON-LD. |
| Other certifications | Name, code, issuer, verify URL (and badge) for each. The page fits up to 8; more open the pop-up. |
| More client logos | Name, logo file (SVG preferred) and optional link. Every logo shows on the page (no "+N more" since the pop-up lost its client list); past 8 they wrap to a second row and the page tightens its spacing on short windows. |

## Decisions taken, to confirm

| Item | What the page does | Why |
|---|---|---|
| Intro and subtitle copy | Two paragraphs (what I build; what I've built for clients) and the role "Power BI & Microsoft Fabric consultant, data engineer, AI & n8n automations" | Written 12-02 from repo facts only: the old /about body, the two client showcases (freight forwarder, coal mine). The owner reviews the wording. |
| Pop-up stage comments | Process copy under the owner's four stages | They promise nothing beyond the site's existing lines (free first consultation, fixed scope or monthly hours, documentation and handover). The timing figures are the owner's. |
| Pop-up hash | Still `#experience` after the rename | Shared links keep working; the GA `modal_open` content id stays `experience`. |
| Client order and names | X5 Group, Realweb, ISS Global Forwarding, eapteka, Citilink (owner, 12-02) in `siteConfig.clients` | The names came from the owner on 11-27. eapteka's and Citilink's wordmarks were redrawn in Latin letters (Citilink's Cyrillic tagline dropped); the owner should eyeball both. |
| Client links | Each logo opens the company's site in a new tab | As on the old page (owner, 11-27). |
| Service links | "Power BI & Fabric reports", "n8n automations", "AI chats over your data" go to `/work`; "Data engineering" to `/services` | /work has no kind filter yet. |
| Contacts | LinkedIn, GitHub (YouTube once set), then the email, under the photo | Owner, 12-02. The email sits last in the same row and wraps to its own line when the profiles fill the photo's width. |
| Upwork | Off the page and out of the Person's `sameAs` | Spec §10. `siteConfig.social.upwork` is unused. |
| Availability | The hero no longer says "Available for new projects" (owner, 12-02); the footer keeps "Available" | `about.available` / `availableLabel` were removed with it. |
