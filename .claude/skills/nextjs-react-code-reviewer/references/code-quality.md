# Code quality and readability

Review category 2 of 5: readability, redundancy, dead code, unnecessary state and effects.

- **Unnecessary `useEffect`** — the single most common React smell. Effects that should be:
  - Computed during render (derived state).
  - Event handlers (run on user action, not on render).
  - Done at the data source (fetch in a server component instead of an effect).
  - Cf. React docs: "You Might Not Need an Effect."
- **Redundant state** — storing what can be derived from existing state or props.
- **Misuse of `useState`** — values that don't drive renders should be `useRef`, not state.
- Unused imports, variables, props, exports. Dead code paths.
- Magic numbers / strings without named constants.
- Unclear naming — single-letter vars outside loop indices; vague names like `data`, `handle`, `result`, `temp`; generic `Wrapper` / `Container` / `Helper` components.
- Excessive nesting. Early returns and guard clauses flatten control flow — prefer them to nested `if/else` chains.
- Long components and functions doing several things. If you can't summarize the function in one sentence without "and," it's two functions.
- Deeply nested ternaries and clever one-liners that obscure intent.
- Repeated logic that should be extracted (custom hook for stateful logic, utility function for pure logic).
- Comments that restate the code instead of explaining the _why_. Code says what; comments should say why.
- TypeScript: `any`, unjustified `as` casts, missing return types on exported APIs, weak types where a discriminated union would prevent invalid states.
