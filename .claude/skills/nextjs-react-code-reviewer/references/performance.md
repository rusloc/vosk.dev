# Performance

Review category 3 of 5: render performance, looping strategies, bundle size and data fetching.

**Render performance:**

- Inline objects / arrays / functions passed as props to memoized children, defeating the memoization. (Caveat: with React Compiler / React 19, manual memoization is often unnecessary — check what the project actually uses before reflexively recommending `useMemo`/`useCallback`.)
- Missing or unstable `key` on list items; using array index as key when items can reorder, insert, or delete.
- Heavy computation in render bodies that could be memoized or moved out.
- Context providers wrapping the app with frequently-changing values, causing wide re-renders. Split contexts by update frequency, or move to a state library that supports selectors.

**Algorithmic — looping strategies:**

- O(n²) inside render or hot paths — nested `.find` / `.includes` over the same array. A `Map` or `Set` lookup is O(1).
- Repeated `.filter().map().reduce()` chains that walk the array multiple times when one pass would do. (Only call this out when the array can plausibly be large; on a 5-item nav menu it's noise.)
- Sorting or copying inside render when the result is stable across renders.
- `JSON.parse(JSON.stringify(x))` for cloning when `structuredClone` exists.
- `.forEach` + `push` to an external array when `.map` / `.filter` / `.flatMap` express the intent more clearly.

**Bundle size:**

- Importing whole libraries for one function (`import _ from 'lodash'` vs `import debounce from 'lodash/debounce'` — or just writing the 5-line debounce).
- Heavy components shipped to clients that don't need them — candidates for `next/dynamic` (with `ssr: false` if appropriate) or for moving to a server component entirely.
- Missing `next/image`, `next/font`, `next/script` where they'd help (lazy loading, automatic optimization, preventing layout shift).
- Polyfills shipped for browsers that don't need them.

**Data fetching:**

- Sequential `await`s for independent calls — that's a waterfall. `Promise.all` collapses it to one round-trip.
- Client-side fetching for data that should be server-rendered. Round trip cost: client → API → DB → API → client, vs. RSC: server → DB → server.
- N+1 queries on the server (loop calling the DB once per item).
- Missing or wrong cache config in `fetch()` — `cache: 'force-cache'` / `'no-store'`, `next: { revalidate, tags }`. Be explicit.
- Missing `revalidateTag` / `revalidatePath` after mutations, leading to stale UI.
- Over-fetching — pulling whole rows when a few columns are needed.
