---
target: ga-gtm-admin/SKILL.md
kind: slim
class: mechanical
evidence: dream.py weekly 2026-12-06: entry file 292 lines (cap 150), ~3,900 tokens per load; used in 1 session in 30 days; no references/ folder
source: unnamed
risk: low; text moves unchanged
status: proposed
---

## Problem
The entry file loads ~3,900 tokens each time, mostly setup and admin detail that a given task rarely needs.

## Change
Move these sections unchanged into new reference files and leave one pointer line each in their place:

| Section (current lines) | New file | Pointer line left in SKILL.md |
|---|---|---|
| "## 1. Find out what you can actually do" (22-91: both MCP servers, neither connected, setup commands) | `references/mcp-setup.md` | `## 1. Tools: check which MCP servers answer first; setup and fallbacks in references/mcp-setup.md.` |
| "### Change routine" (120-144) | `references/gtm-change-routine.md` | `Every container change follows references/gtm-change-routine.md.` |
| "## 4. GA4 property administration" (224-276) | `references/ga4-admin.md` | `## 4. GA4 property administration: references/ga4-admin.md.` |

Result: about 145 lines in the entry file.

## Why here
Layer 3, cost only. Nothing changes in what the agent does.

## Check
`dream.py skills` no longer flags the entry size; the skill's three evals pass unchanged.
