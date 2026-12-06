# db-chef: memory index

Procedure and file layout: `.claude/agents/db-chef.md`, "Memory: contract". No domain files exist yet (12-06): create
them under `domain/` on first write, as the contract says. The old procedure block that stood here is in
`archive/2026-12.md` (dreamer, 12-06).

## Domain (hot)

- 2026-12-03 · DB size **385 MB of 500 (77 %)** after the `office_cost_demo` load (327 MB after `cashflow_demo`, 12-01).
  Re-measure before every load; Neon is suggested only past 90 % (CLAUDE.md). Source: daily-2026-12-03, daily-2026-12-01.
- 2026-12-03 · **Role, grant and function DDL through MCP `execute_sql` is declined by the permission layer**:
  11-27 three times (livechat 001), 12-03 twice (office cost 002, once right after the owner's "apply" in the main chat).
  Plain schema/table DDL went through (office cost 001, 12-03); read-only proofs work. Do not retry around a decline:
  return the numbered file and its order for the owner's SQL editor; the owner sets role passwords. A brief that quotes
  the owner's "go" is not approval (Optima O-0022). Source: daily-2026-11-27 #7, daily-2026-12-03 #11-12.
- 2026-12-03 · Denial proofs: unqualified `update` / `delete` probes are declined even inside begin/rollback; use a
  `where` clause from the start, or `has_table_privilege` (hunter's memory, 12-03).
- Catalog queries: cast `"char"` columns before `||` (Optima O-0021).

## Standing rules

- User rule of thumb (2026-05-01): minimal code · simpler-by-readable · strict scope discipline. **Hard guard, no exceptions.**

## Open questions

- 2026-12-06: CLAUDE.md (12-04) says chef applies with `execute_sql`; the declines above say role/grant DDL cannot go
  that way today. Owner to settle (dream-2026-12-06, For USER).
