---
target: js-ts-webapp-review/SKILL.md, step 2 (inventory script)
kind: add
class: meaning
evidence: O-0007 (confirmed x2), O-0008 (x3), O-0012 (x2); review runs 2026-11-25
source: unnamed
risk: low
status: proposed
---

## Problem
The skill says to treat `scan.mjs` output as leads, but not the two ways it misleads, nor how to scan committed code
while the working tree holds unfinished work on Windows.

## Change
After the paragraph ending "If Node is missing, collect the same numbers with `wc`, `grep` and `find`, and say so in
the report.", add:

```
Known limits of the scan:
- Path aliases resolve only from a `tsconfig.json` in the target folder. Run it on the folder that holds the
  tsconfig and check the "Aliases resolved" line; scanning `src/` alone drops every `@/` import (false orphans,
  low fan-in, cycles on relative imports only).
- The longest-function list can credit a large factory's length to a small arrow declared just above it. Open each
  lead at its line before citing a name or a length.
- To scan committed code while the tree is dirty: `git archive -o head.tar HEAD`, then extract the file. On Windows
  Git Bash, piping `git archive` into `tar` fails; write the file first.
```

## Why here
Layer 3: these are limits of the skill's own script; only the skill can warn every user of it.

## Check
Then promote O-0007, O-0008 and O-0012 to `js-ts-webapp-review/SKILL.md`.
