---
target: <kit>/.kit/optima.md (shared Optima)
kind: lessons
class: meaning
evidence: O-0018..O-0022, all confirmed with evidence in the project's .optima/optima.md (2026-12-06); patterns P-002, P-003, P-005, P-006, P-007
source: unnamed
risk: low
status: proposed
---

## Problem
This project keeps a local Optima (no shared file), so five general lessons confirmed this week reach no other project.

## Change
Add these entries to the shared Optima as they stand (titles, finding, do, evidence; no names in them). Copy with
`optima.py export --since 2026-11-30` from the project, minus O-0023 (project scope):

| id | kind / area | title |
|---|---|---|
| O-0018 | gotcha / tooling | Long quoted heredocs in the Bash tool fail: 'unexpected EOF while looking for matching' |
| O-0019 | gotcha / tooling | A project-bound Vercel MCP rejects list_deployments when projectIds is passed |
| O-0020 | gotcha / web | prettier-plugin-tailwindcss trims the leading space of a concatenated class fragment |
| O-0021 | gotcha / sql | text \|\| a catalog "char" column fails with 42725 operator is not unique |
| O-0022 | gotcha / tooling | An owner's 'go' relayed in a subagent brief does not pass the permission check |

O-0018 and O-0022 hold for every project run in this harness; consider them for the Bash and delegation guidance of
the kit's agent template as well (a separate proposal once a second project confirms them).

## Why here
Layer 2 (Optima), shared: the cheapest place another project's agents will find them at task start.

## Check
`optima.py find heredoc` in another project returns O-0018 after the next sync.
