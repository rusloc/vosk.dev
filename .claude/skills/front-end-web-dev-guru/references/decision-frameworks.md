# Decision Frameworks (the "right solution choice")

The most expensive bugs come from picking the wrong primitive, not from implementing the right one badly. Default to these decision rules.

## Sections

1. Server Component vs. Client Component (Next.js App Router)
2. Server Action vs. Route Handler
3. State management decision tree
4. Memoization
5. CSS Layout: Flexbox vs. Grid
6. `useEffect` — when it's actually correct
7. Build tool selection

## Server Component vs. Client Component (Next.js App Router)

```
Does this component need:
  - useState / useReducer / useEffect / useRef on a DOM node?
  - browser APIs (window, document, localStorage, IntersectionObserver)?
  - event handlers (onClick, onChange, onSubmit)?
  - context that's only set on the client?
→ YES to any: 'use client' (Client Component)
→ NO to all:  Server Component (default)

Then push the 'use client' boundary AS FAR DOWN the tree as possible.
A page is usually a Server Component that fetches data and renders Client
Components for the interactive bits.
```

**Common mistake**: marking a whole page `'use client'` because one button needs interactivity. Extract the button.

## Server Action vs. Route Handler

```
Trigger:  form / button / mutation initiated from your own React UI?
          → Server Action (app/actions.ts; called via form action= or invoked directly)

Trigger:  external clients (mobile app, third-party, webhook, cron)?
          → Route Handler (app/api/.../route.ts)

Need:     stream binary, return non-JSON, custom headers/status,
          CORS for cross-origin callers, websockets-via-SSE?
          → Route Handler

Need:     simple mutation + revalidatePath/Tag + redirect?
          → Server Action (less ceremony, type-safe, automatic CSRF protection
            for form-action invocations)
```

## State management decision tree

```
Is the value:
  - Computable from props/other state?         → derive (no state needed)
  - URL-shaped (filter, page, tab)?            → search params via useSearchParams()
  - Server data (lists, user, settings)?       → Server Component fetch + cache,
                                                 OR TanStack Query / SWR if client-fetched
  - Used by 1 component?                       → useState
  - Used by 2-3 nearby components?             → lift to common parent
  - Used across the tree, rarely changing?     → React Context (split contexts!)
  - Used across the tree, frequently changing? → Zustand / Jotai
  - Genuinely global complex state machine?    → XState or Redux Toolkit
```

**Reach for Redux only after Context + Zustand have failed you.** Most apps don't need it.

## Memoization

```
Default: don't memoize. React is fast.

Memoize when:
  - You profiled and confirmed unnecessary re-renders are a real cost.
  - The value/callback crosses a React.memo boundary.
  - The value is the dep of a child's useEffect/useMemo and re-creating it
    breaks downstream memoization.
  - The computation itself is expensive (>1ms).

Don't memoize when:
  - The component renders rarely.
  - Children don't care about referential equality.
  - The "memoized" value depends on every prop anyway (you saved nothing).
```

`useCallback`/`useMemo` aren't free — their deps array runs on every render.

## CSS Layout: Flexbox vs. Grid

```
Two-dimensional (rows AND columns)?  → Grid
One-dimensional row or column?       → Flexbox
Component-level responsive?          → Container queries (@container)
Page-level responsive?               → min-width media queries (mobile-first)
```

They compose: Grid for the page, Flexbox inside cells.

## `useEffect` — when it's actually correct

```
useEffect IS for:
  - Synchronizing with external systems (DOM nodes, WebSocket, browser API,
    third-party widget).
  - Subscribing to / unsubscribing from a source.

useEffect is NOT for:
  - Computing derived state (just compute it inline).
  - Resetting state when props change (use key= to remount, or compute inline).
  - Notifying parents (do that in the event handler that caused the change).
  - Initializing data on mount that you could fetch in a Server Component.
```

## Build tool selection

```
Next.js app?                               → Use Next.js's built-in Turbopack/Webpack
Vue/Svelte/React SPA, library, Storybook? → Vite (default)
Inherited Webpack project?                → Stay on Webpack, audit loaders
Throwaway prototype, marketing one-pager? → Parcel (zero-config) or Vite
```
