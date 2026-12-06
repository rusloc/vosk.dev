# Decision Frameworks

Decision trees for the choices made in every test task: runner, test level, RTL query, event API, query variant.

## Jest vs. Vitest

```
New Next.js / Vite project, no existing test setup?
  → Vitest. Native ESM, no Babel config, ~5x faster cold start, watch mode is instant.

Existing Jest config, large test suite already passing?
  → Jest. Migration cost rarely worth it unless the suite is slow.

Need to test code using import.meta, top-level await, or pure ESM deps?
  → Vitest. Jest's ESM support is still flagged experimental and brittle.

Heavy use of jest.mock() with deep module graph?
  → Jest is more mature here. Vitest's vi.mock() works but has subtle hoisting gotchas
    (see references/unit-testing.md).
```

## Unit vs. Integration vs. E2E (the test trophy)

```
Pure logic (utils, reducers, formatters, domain functions, validators)
  → Unit test. Fast, deterministic, high count.

A component that renders, takes user input, and produces output
  → Integration test with RTL. Render the real component tree, mock only the network
    (use MSW). This is where the bulk of your tests should live.

A flow across multiple pages (signup → email confirmation → first action)
  → E2E with Playwright. Few of these, slow, but highest confidence.

A single hook in isolation
  → renderHook from @testing-library/react.
  But: if the hook is only used in one component, just test the component instead.
```

## React Testing Library query priority

Always pick queries in this order. The lower you go, the more brittle and the less it reflects real user behavior:

1. `getByRole` (with `name` option) — what assistive tech sees. **This is the default.**
2. `getByLabelText` — for form fields.
3. `getByPlaceholderText` — only if there's no label.
4. `getByText` — for non-interactive text.
5. `getByDisplayValue` — for filled-in inputs.
6. `getByAltText` — for images / `<area>` / image `<input>`.
7. `getByTitle` — last resort, screen readers often skip it.
8. `getByTestId` — escape hatch. If you're reaching for this, ask why the role/label query failed first.

If `getByRole` doesn't find it, the element probably isn't accessible. **That's a real bug**, not a test-writing problem. Surface it.

## `userEvent` vs. `fireEvent`

```
Anything a user actually does (click, type, tab, hover, paste)
  → userEvent. Simulates the full event sequence (focus, keydown, keypress, input, keyup).
    Catches bugs fireEvent misses (onBlur not firing, onKeyDown not preventing default).

Programmatic events the user can't trigger (e.g., 'beforeinstallprompt', custom events)
  → fireEvent.

Setting an input value without going through a keyboard
  → userEvent.clear() then userEvent.type(). Don't fireEvent.change with a value —
    that skips the focus / blur cycle and hides controlled-input bugs.
```

## `getBy*` vs. `queryBy*` vs. `findBy*`

```
Element should be there NOW                → getBy*    (throws if missing)
Element should NOT be there                → queryBy*  (returns null if missing)
Element will appear ASYNC (after fetch)    → findBy*   (returns a Promise, retries)
```

Common bug: using `getByText('Loading...')` then expecting the loaded UI in the next line. The `getBy` runs synchronously — you need `findBy` for the loaded state, or `waitForElementToBeRemoved` for the loader.
