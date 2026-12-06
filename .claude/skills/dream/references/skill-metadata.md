# Freshness stamps on skill references

A reference file that states facts about a product goes stale without anyone noticing. Three frontmatter keys let `dream.py skills` list the files that are due, so the weekly kit pass re-checks a few files and not the whole kit.

```markdown
---
verified: 2026-12-04
volatility: high
sources:
  - https://learn.microsoft.com/fabric/data-factory/incremental-copy
  - https://learn.microsoft.com/fabric/onelake/onelake-shortcuts
---
```

| Key | Meaning |
|---|---|
| `verified` | The date someone last compared this file with its sources. Not the date it was edited. |
| `volatility` | How fast the subject changes. Sets the re-check interval. |
| `sources` | Primary pages only: vendor docs, release notes, a spec. No blogs, no forums. One to four URLs. |

| `volatility` | Re-check after | Typical subjects |
|---|---|---|
| `high` | 30 days | preview features, limits and quotas, SDK and CLI names, pricing, Fabric, Foundry, Supabase platform, n8n nodes |
| `medium` | 90 days | framework versions and APIs (Next.js, dbt, DuckDB), Power BI features, Postgres minor releases |
| `low` | 365 days | methods and principles: Kimball, data vault, normal forms, testing strategy, design rules |

## Rules

- A file with no `sources` cannot be verified. Give it sources or mark it `volatility: low` and treat it as a method file.
- Stamp only after a real check. A stamp is a claim; a wrong stamp hides a stale file for months.
- A file that mixes method and product facts should be split. The method half becomes `low`.
- `SKILL.md` entry files carry no stamp. They hold workflow and pointers; product facts belong in references.
- When a check finds a change, the reference is edited through an approved proposal, and `verified` is set in the same change.
- Unstamped files are counted in the worklist, not flagged one by one. Stamp the most used skills first.
