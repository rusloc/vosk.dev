# Architecture (Next.js specifics)

Review category 5 of 5: where code runs, how data is fetched and cached, and the cross-cutting choices.

- **App Router vs Pages Router** — note which is in use; flag inconsistent mixing. The rest of this section assumes App Router; if Pages Router, translate accordingly (`getServerSideProps` / `getStaticProps` / `getStaticPaths` / API routes).

**Within App Router:**

- **RSC vs Client Component placement.** Default to server. `'use client'` should sit on the smallest leaf that needs interactivity. Pulling `'use client'` up to a layout or page because one button needs `onClick` is a common mistake — split out the interactive piece.
- **Data fetching at the right layer.** Fetch in server components close to where data is used; pass plain serializable data down. Avoid fetching the same data in multiple places — use React `cache()` or rely on `fetch` deduplication within a request.
- **Streaming and Suspense.** Slow data dependencies should be wrapped in `<Suspense>` with a fallback (or use `loading.tsx`) so the fast parts of the page paint immediately.
- **`loading.tsx` and `error.tsx`** — present where they should be?
- **Caching strategy.** Understand whether the route is static, ISR, or dynamic, and whether that's intentional. Look for accidental dynamic rendering (use of `cookies()`, `headers()`, `searchParams`, dynamic `fetch`) where static would have worked, and the inverse (caching things that shouldn't be cached, like per-user data).
- **Server actions vs route handlers.** Mutations from the same app: server actions (`'use server'`). Public APIs / webhooks / non-Next clients: route handlers (`route.ts`). Flag misuse — building a route handler when a server action would be simpler, or using a server action where a public API was needed.
- **Middleware.** Auth / redirects / rewrites / locale negotiation are appropriate. Heavy logic or DB calls in middleware are usually wrong (it runs on every matched request, often at the edge with limited APIs). Auth in middleware is fine for redirects but must be backed up by checks in the actual handler.
- **Edge vs Node runtime.** Edge is fast and globally distributed but has constraints (no Node APIs, limited DB drivers). Flag mismatches — e.g., a Node-only DB driver in an edge runtime route.

**Cross-cutting:**

- **State management.** Many apps reach for Redux / Zustand / Jotai when URL state (`searchParams`), server state (TanStack Query / SWR / RSC), or local `useState` would suffice. Server state should not live in client stores — it gets stale and double-sourced.
- **Forms.** Server actions + `useFormState` / `useActionState` / `useFormStatus` give progressive enhancement and work without JS. Native form posts where possible. Client-side libraries (React Hook Form, Formik) are fine but assess whether the complexity is justified.
- **Auth.** Identify the auth model (NextAuth/Auth.js, Clerk, Supabase, custom) and flag obvious gaps: missing checks, trusting client-side user IDs, sessions in `localStorage`, auth state inferred from URL.
- **Database access.** Connection pooling (especially serverless), edge-compatible drivers, ORM N+1 patterns, transactions where multiple writes need atomicity, missing indexes implied by the query patterns.
- **Observability.** Logging on server actions and route handlers, error reporting (Sentry-style), basic tracing — flag total absence.
