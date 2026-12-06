---
name: ai-chat-in-reports
description: report AI chat: assessed 2026-11-05, decided as ADR-0005 and live since 11-06; what was rejected and why
type: project
---

Assessed 2026-11-05 (`.log/report/2026-11-05-ai-chat-in-reports-plan.md`); decided as ADR-0005 and live since 11-06:
closed tools over the report engine, run **server-side** in `/api/chat/<report>` (CLAUDE.md Stack, 11-06 addition).
Old "nothing built, ten decisions pending" text: `archive/2026-12.md` (dreamer, 12-06).

**Still holds:** rejected from the owner's brief: Parquet in `public/` for chat data, DuckDB-WASM, text-to-SQL, any
Fabric capacity. Copilot / Q&A / data agents cannot serve anonymous visitors without F2 capacity *and* signed-in
licensed viewers.

**How to apply:** do not re-open DuckDB-WASM or text-to-SQL unless the owner overrides the data rule explicitly.
