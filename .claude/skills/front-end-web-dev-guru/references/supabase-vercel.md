# Supabase & Vercel (front-end side)

```ts
// Singleton browser client — DO NOT instantiate per render
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database.types";

export const supabase = createBrowserClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);
```

Rules: never ship `service_role` to the client (it bypasses RLS). Use `createBrowserClient` in Client Components, `createServerClient` in Server Components / Route Handlers / Server Actions. Generate types with `npx supabase gen types typescript`. Cache reads with TanStack Query/SWR — Supabase JS doesn't cache.

For Vercel: env vars in dashboard (never repo), `NEXT_PUBLIC_*` ships to client, Edge Runtime for streaming/low-latency, Node Runtime for heavy SDKs. Enable Speed Insights and Analytics — free real-user CWV data. See `references/nextjs.md` § Vercel deployment.

For auth architecture, defer to `web-app-architect`. For schema and RLS, defer to `db-schema-architect`.
