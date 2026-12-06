# Correctness

Review category 1 of 5: bugs, security holes and things that break in production.

- Logic bugs, off-by-one errors, type coercion bugs, incorrect comparisons, wrong operator precedence.
- `useEffect` dependency arrays — missing deps, lying empty arrays, stale closures, deps that reference unstable identities and cause infinite loops.
- Race conditions in async effects (the classic: `useEffect(() => { fetch().then(setData) })` with no cleanup or stale-response guard — a fast-typing user can produce out-of-order responses).
- Hydration mismatches: server output diverging from first client render. Common causes: `Date.now()`, `Math.random()`, `new Date().toLocaleString()`, browser-only APIs, conditional rendering on `typeof window`, locale-dependent formatting without proper handling.
- Server / client boundary mistakes:
  - `'use client'` files importing server-only code (DB clients, secrets, `fs`).
  - Server components passing non-serializable props (functions, class instances, Maps/Sets in some setups) to client components.
  - Secrets accidentally exposed via props or `NEXT_PUBLIC_*` env vars.
- Auth and authorization: missing checks on route handlers / server actions; trusting client-supplied user IDs; session validation gaps; auth handled only in middleware (which must be defense in depth, not the only line).
- Input validation on the server: untrusted body / query / params reaching the database or filesystem without validation. Flag any server endpoint without input parsing (Zod, Valibot, manual checks).
- Injection: raw string interpolation into SQL / NoSQL queries, shell commands, or HTML.
- `dangerouslySetInnerHTML` with user-controlled input — XSS.
- Error handling: unhandled promise rejections, swallowed errors, generic try/catch that hides bugs, leaking raw DB errors back to the client.
- Missing loading and empty states in UI.
