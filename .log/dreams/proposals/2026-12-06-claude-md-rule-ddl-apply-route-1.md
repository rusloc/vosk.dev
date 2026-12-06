---
target: CLAUDE.md, Supabase section, bullet "Supabase MCP calls go through db-chef"
kind: rule
class: meaning
evidence: P-005; daily-2026-11-27 #7 (DDL through MCP execute_sql declined a third time, at the owner's request), daily-2026-12-03 #12 (role DDL 002 declined twice, once after the owner's "apply" in the main chat)
source: unnamed
risk: medium; either option changes how every schema goes live
status: proposed
---

## Problem
CLAUDE.md (12-04) says chef applies with `execute_sql` from a numbered SQL file. On every attempt so far, role, grant
and function DDL through MCP `execute_sql` was declined by the permission layer; table DDL and read-only proofs went
through. Agents retried, and the owner pasted the files into the SQL editor anyway.

## Change
Pick one (the owner's call):

A. Keep the rule and make the harness match: add a project permission rule that allows `mcp__supabase__execute_sql`
   for db-chef (an allow entry in `.claude/settings.json`), knowing it then also allows role and grant changes.

B. Make the rule match the harness. Append to the bullet, after "Chef applies with `execute_sql` from a numbered SQL
   file and has no `apply_migration` (`schema_migrations` stays `qbo`'s).":
   ` Role, grant and function DDL is declined through MCP today (11-27, 12-03): chef returns those files in apply order
   for the owner's SQL editor and runs the read-only proofs after; it does not retry a declined call.`

## Why here
The fact is already in db-chef's memory (layer 1), but the main chat briefs chef to apply from CLAUDE.md, so the
mismatch sits at layer 5 (or 6 for option A).

## Check
P-005: no declined DDL call in the friction ledger for 30 days.
