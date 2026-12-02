# vosk.dev: Contact page, build handoff

This bundle describes the redesigned **Contact page** (`/contact`) for vosk.dev, for the AI coding agent that will build it.

## Read in this order

1. `SPEC.md`: the build spec. Layout, form, states, prefill from case studies, responsive rules, accessibility, SEO, analytics and acceptance criteria. **This is the source of truth.**
2. `api/contact-endpoint.md`: the server contract. Request/response, validation, spam protection, email delivery and rate limits.
3. `content/contact-form.schema.json`: JSON Schema for the form payload. Use it for both client and server validation.
4. `content/contact.json` + `content/types.ts`: page copy and options.
5. `tokens.css`: shared design tokens (the Showcase/About file plus error and form tokens).
6. `seo/jsonld-contact.json`: ContactPage structured data.
7. `design-reference/contact.dc.html`: the approved mockup from the design canvas.

## About the design-reference file

It is a mockup for a design tool's runtime, **not production code**:

- Ignore `<x-dc>`, `<helmet>`, `<sc-if>`, `<sc-for>`, `{{ … }}`, `support.js` and the `<script type="text/x-dc">` block.
- Use it for structure, copy, order and exact inline style values.
- It contains all four states (form, prefilled, error, sent), switched by `sc-if` blocks.

## Prompt to give the agent

> Implement the Contact page for vosk.dev from the attached handoff bundle. Follow `SPEC.md` and `api/contact-endpoint.md` exactly; they override the mockup where they differ. Reuse the site's existing header, footer, routing, email-sending setup (if the current contact form already sends mail, keep that transport) and analytics/consent setup. Validate with `content/contact-form.schema.json` on both client and server. Make the form work without JavaScript (plain POST + redirect), then enhance it. Finish by checking every item in the spec's "Acceptance criteria" section and report which pass.

## Still to be supplied by the site owner

Anything in `[square brackets]` in `content/contact.json`: the real reply time, the booking calendar URL (or remove that row), the LinkedIn URL, and the case-study titles map (generated from the Showcase content).
