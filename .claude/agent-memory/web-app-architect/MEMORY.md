# Web App Architect — Memory Index

## Collaboration

- [Project: AI chat in reports](project_ai_chat_in_reports.md) — decided as ADR-0005, live 11-06; what was rejected and why

## Domain

<!-- format: <file> — N entries · <fresh>/<verified>/<aging> · hot: <top IDs> · <PREFIX>-NNN -->

- [decisions.md](domain/decisions.md) — 1 entry · durable · hot: DEC-001 (Supplier Inbox: replay + video public, live runs on a secret per-prospect page; OIDC, no Azure secret) · DEC-NNN
- [conventions.md](domain/conventions.md) — 1 entry · 1/0/0 · hot: CNV-001 (per-instance limiter + CDN cache on public report routes; not a spend control) · CNV-NNN
- [candidates.md](domain/candidates.md) — 1 awaiting second hit (CAND-001: abuse counters in Postgres under an advisory lock)
- [coverage-map.md](domain/coverage-map.md) — last pass 2026-12-04 (Supplier Inbox live-demo page)
- journal.md — 3 lines (last 2026-12-04)

## Open questions

- 2026-12-04: Supplier Inbox live page — owner agrees the Stack amendment and picks: second Vercel project (Python) vs TS port, managed identity vs app registration, caps / minting a link as the "go", client uploads. See the end of `.log/report/2026-12-04-supplier-inbox-live-page-design.md`.
