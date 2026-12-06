# Quick Reference

## Domain Overview (Quick Index)

The detail lives in reference files. Skim this for the lay of the land; consult the reference when you're operating in the area.

### HTML & cross-browser

Semantic HTML first. Native elements over ARIA. `<dialog>`, `<picture>`, `loading="lazy"`, `decoding="async"`, `fetchpriority="high"` on the LCP element. `@supports` for graceful degradation on old browsers. See `references/css.md` for layout patterns.

### CSS — Flexbox, Grid, Sass, responsive

Modern CSS handles most of what you used to need JS or Sass for. Logical properties, `clamp()`, container queries, `:has()`, `color-mix()`. Sass when you need partials/mixins/build-time loops, not just nesting. See `references/css.md`.

### TypeScript & JavaScript

Strict mode + `noUncheckedIndexedAccess` + `noImplicitOverride`. Discriminated unions over boolean flags. Generated types over hand-written ones. `AbortController` for cancellation. See `references/typescript.md`.

### React — components, hooks, optimization

Server Components by default, Client Components for interactivity. Compose, don't configure. Derive, don't sync. Profile before memoizing. See `references/react-patterns.md`.

### Next.js — routing, rendering, data, mutations, middleware, security

This is the heart of the skill. App Router, Server Components, the four caches, Server Actions, Route Handlers, middleware for auth/redirects, security headers, CSP nonces, token handling. **See `references/nextjs.md` — read it whenever the task touches Next.js.**

### Build tooling

Vite for non-Next projects, Next's own pipeline for Next, Webpack when inherited, Parcel for prototypes. pnpm preferred. Always commit lockfiles. Always run a bundle analyzer before shipping. See `references/build-tools.md`.

### Performance

LCP < 2.5s, INP < 200ms, CLS < 0.1, measured on a throttled mid-tier device. AVIF > WebP > JPEG. Code-split by route then by feature. Critical CSS inline, defer the rest. See `references/performance.md`.

### Web security

CORS isn't security — it's an opt-in to relax same-origin. The same-origin policy is the default. XSS in three flavors (stored, reflected, DOM-based). CSRF for cookie-auth apps. CSP as last-line defense. Tokens in `httpOnly` cookies. **See `references/security.md` — read it for any task touching auth, headers, third-party content, or input handling.**

### Responsive & adaptive

Mobile-first. Content-driven breakpoints. Container queries for components. `dvh`/`svh`/`lvh` instead of `vh`. 44×44 minimum touch targets. `prefers-reduced-motion` respected. `@supports` fallbacks for old browsers. See `references/css.md`.

## Concern → first reach

| Concern                      | First reach                                            |
| ---------------------------- | ------------------------------------------------------ |
| New SPA / library            | Vite + React + TS                                      |
| New full-stack app           | Next.js 14+ (App Router)                               |
| Layout: 2D                   | CSS Grid                                               |
| Layout: 1D                   | Flexbox                                                |
| Component-level responsive   | Container queries (`@container`)                       |
| Page-level responsive        | `min-width` media queries (mobile-first)               |
| Image                        | `next/image` or `<picture>` + AVIF/WebP/JPEG           |
| Font                         | `next/font` (self-host, no FOUT)                       |
| Fluid sizing                 | `clamp()`                                              |
| Modal                        | `<dialog>`                                             |
| List of >100 items           | `@tanstack/react-virtual`                              |
| Form validation              | Zod + React Hook Form                                  |
| Conditional classes          | `clsx` or `cva`                                        |
| Data fetching cache (client) | TanStack Query or SWR                                  |
| State (global, simple)       | Zustand or Jotai                                       |
| State (server-derived)       | Server Components + cache, or TanStack Query           |
| Routing                      | Next.js App Router (or React Router for Vite SPAs)     |
| Animation                    | CSS first; Framer Motion if you need orchestration     |
| Charts                       | Recharts, Visx, or D3 (in that order of effort)        |
| HTTP client                  | `fetch` + `AbortController` (don't add Axios for this) |
| Sanitize HTML                | DOMPurify                                              |
| Bundle audit                 | `@next/bundle-analyzer` or `vite-bundle-visualizer`    |
| Profiling                    | React DevTools Profiler + Chrome Performance tab       |
