---
target: CLAUDE.md, "Conventions" > "Git"
kind: rule
class: meaning
evidence: P-008; git blocks left unrun or half-run on 6 days (11-27, 11-28, 12-02, 12-03, 12-04, 12-06); 12-06 a commit sat unpushed 7 min and the owner reported "i dont see changes" (daily-2026-12-06 #1); 12-02 read as "Vercel has not updated"
source: unnamed
risk: low; one extra read-only line per block
status: proposed
---

## Problem
When a pasted git block stops after `commit` (or is never run), nothing tells the owner. The agent's usual check, a
deploy read, has been unavailable since 12-03 (Vercel MCP 410), so an unpushed commit and a failed build look the same.

## Change
In CLAUDE.md "Git", replace the example block

```bash
git add "<paths>"
git commit -m "<type>: <message>"
git push
```

with

```bash
git add "<paths>"
git commit -m "<type>: <message>"
git push
git status -sb
```

and add one bullet after it:
`- Every block ends with git status -sb; its first line must read ## main...origin/main with no [ahead N]. When the
owner says a change is not live, read git status -sb first, then the deploy.`

## Why here
Layer 5 (CLAUDE.md): the blocks are run by the owner, so no agent memory or skill reaches the moment of failure; the
block's own last line does. The handover rule already lives in CLAUDE.md "Git", so this adds no second copy.

## Check
P-008 has no "not live / no change" report caused by an unpushed commit for 30 days.
