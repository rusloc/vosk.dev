# vosk.dev: Showcase item page, build handoff

This bundle describes the redesigned **Showcase item page** (`/work/{slug}`) for vosk.dev.
It is meant for the AI coding agent that will build it into the existing site.

## Read in this order

1. `SPEC.md`: the build spec. Layout, components, pop-ups, responsive rules, accessibility, SEO, analytics and acceptance criteria. **This is the source of truth.**
2. `tokens.css`: colours, type, radii, spacing and shadows as CSS custom properties.
3. `content/types.ts`: the content model for one showcase item.
4. `content/*.json`: two filled examples (a Power BI report and an n8n + AI chat item).
5. `seo/*.json`: JSON-LD templates with `{{placeholders}}`.
6. `design-reference/*.dc.html`: the approved mockups, exported from the design canvas.

## About the design-reference files

They are mockups written for a design tool's runtime, **not production code**:

- Ignore `<x-dc>`, `<helmet>`, `<sc-if>`, `<sc-for>`, `{{ … }}` holes, `support.js` and the `<script type="text/x-dc">` block.
- Use them for structure, copy, order of blocks and exact inline style values (sizes, gaps, colours).
- `{{format}}` = "Power BI" or "Web report"; `{{accent}}` = `#FF9A1F`.
- Each file contains the page **and** its pop-ups (the `sc-if` blocks at the bottom of the file).

## Prompt to give the agent

> Implement the Showcase item page for vosk.dev from the attached handoff bundle. Follow `SPEC.md` exactly; it overrides the mockups where they differ. Match the site's existing framework, routing, header and footer components, and analytics/consent setup. Build one page template driven by the content model in `content/types.ts`, with the two example items in `content/` as fixtures. Render all pop-up content on the server. Finish by checking every item in the spec's "Acceptance criteria" section and report which pass.

## Still to be supplied by the site owner

Anything in `[square brackets]` in the content files: challenge text, results numbers, time-to-build, data sources, screenshots, and the real report and n8n URLs. The page must render cleanly when an optional field is missing (see the "Empty and missing data" section of `SPEC.md`).
