# Structure

Review category 4 of 5: file organisation, separation of concerns, hooks vs utilities.

- One mega-component doing fetching, state, business logic, and presentation — split it.
- Logic that belongs in a custom hook (stateful, reusable) vs a utility (pure, reusable) vs co-located (single-use). Don't extract prematurely; do extract when it's used twice.
- Server vs client split: too much pushed into `'use client'` unnecessarily — the `'use client'` boundary should be as deep as possible. A common smell: `'use client'` at the top of a layout that mostly renders static content because one button needs `onClick`.
- Files that should be split: types, schemas, utilities, hooks, and the component itself crammed into one bloated file.
- Folder structure — feature-based (colocate everything related to a feature: components, hooks, types, tests) generally beats type-based (`/components`, `/hooks`, `/utils`) past a certain size, but don't impose this on a small consistent codebase.
- Prop drilling more than 2-3 levels deep — composition (children-as-render-prop), context, or a state library is probably better.
- Components with too many responsibilities — if the name needs an "And" to be accurate, it's two components.
- Functional breakdown: each function / component should have one clear job. If the function does "validate, transform, save, and notify," that's four functions calling each other.
