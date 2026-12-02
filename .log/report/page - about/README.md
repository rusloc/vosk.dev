# vosk.dev: About page, build handoff

This bundle describes the redesigned **About page** (`/about`) for vosk.dev, for the AI coding agent that will build it.

## Read in this order

1. `SPEC.md`: the build spec. Layout, sections, the Experience pop-up, photo glitch, responsive rules, accessibility, SEO and acceptance criteria. **This is the source of truth.**
2. `tokens.css`: shared design tokens (the same file as the Showcase bundle).
3. `content/types.ts` and `content/about.json`: the content model and the current content.
4. `src/photo-glitch.ts`: a framework-free reference module for the hover glitch on the photo.
5. `seo/jsonld-profile.json`: the ProfilePage + Person structured data.
6. `design-reference/about.dc.html`: the approved mockup from the design canvas.

## About the design-reference file

It is a mockup for a design tool's runtime, **not production code**:

- Ignore `<x-dc>`, `<helmet>`, `<sc-if>`, `<sc-for>`, `{{ … }}`, `support.js` and the `<script type="text/x-dc">` block.
- Use it for structure, copy, order and exact inline style values.
- The photo glitch in the mockup is a rough stand-in (coloured grid cells over a silhouette). Build the real effect from `src/photo-glitch.ts`.
- The Experience pop-up is the `sc-if` block at the bottom of the file.

## Prompt to give the agent

> Implement the About page for vosk.dev from the attached handoff bundle. Follow `SPEC.md` exactly; it overrides the mockup where they differ. Reuse the site's existing header, footer, modal component (if the Showcase pages already have one), routing and analytics/consent setup. Drive the page from `content/about.json` via the types in `content/types.ts`. Use `src/photo-glitch.ts` for the photo effect, adapted to the site's framework. Finish by checking every item in the spec's "Acceptance criteria" section and report which pass.

## Still to be supplied by the site owner

Anything in `[square brackets]` in `content/about.json`: photo, client logo files, other certifications, experience entries, years in BI, languages, review cadence and the verify URLs.
