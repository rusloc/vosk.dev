---
target: js-ts-webapp-review/references/speed.md
kind: add
class: meaning
evidence: O-0009 (confirmed x4), O-0011 (x2), O-0014 (x2); measured Next 16 builds 2026-09-27, 11-25, 11-26
source: unnamed
risk: low
status: proposed
---

## Problem
Section 4 says only "Server-only code or large JSON imported into client modules". Three measured ways a Next.js app
ships server weight to every page are not named, so a review finds them late or not at all.

## Change
Under "## 4. Bundle and loading", after the bullet "Server-only code or large JSON imported into client modules.", add:

```
  - A config or env module that validates with a schema library at load, imported by one client component (often a
    layout-level nav for one string), ships the schema library to every route. Grep `'use client'` files for config
    and env imports; pass the values as props and mark those modules `server-only`.
  - A client component imported by a server page ships on every render of that route, even when only one branch
    renders it. Wrap branch-only client components in a lazy (`next/dynamic`) client wrapper; check a page that never
    renders the branch for the component's strings in its chunks.
  - An object that bundles a node-only reader with the function the browser calls (a codec, a `{ read, check }`
    pair) keeps the reader and its library in the client chunk. Split node-only readers into their own module and
    pass the client only the functions it calls; grep the chunk for a library string to verify.
```

## Why here
Layer 3: the lessons are confirmed in Optima but Optima is read only by agents that load it; the review skill is where
a reviewer looks for what to check.

## Check
After the change, `optima.py promote O-0009 --to "js-ts-webapp-review/references/speed.md"` (and O-0011, O-0014).
