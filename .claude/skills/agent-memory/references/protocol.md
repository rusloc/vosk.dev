# Agent memory protocol

**Contents**

- Parameters
- Layout
- Entry classes
- Stable IDs
- Entry shapes
- MEMORY.md structure
- Freshness, score and citation
- Candidates
- Templates (if on)
- Coverage map and journal (if on)
- Collaboration layer (if on)
- Compression rule (before every append)
- Curation (end of every invocation)
- Quarterly health pass
- What not to save
- Memory and other persistence

Shared procedure for agents that keep project memory under `.claude/agent-memory/<agent-name>/`. Each agent's own file states *what* it captures, its topic files and ID prefixes, and its read and write triggers. This file states *how*: entry shapes, IDs, scoring, promotion, compression, curation. Read it before appending to, restructuring or curating memory. Do not improvise the format.

## Parameters

The procedure is the same for every agent; only these values differ. Use the column for the agent you are.

| parameter | nerd (nextjs-react-nerd-reviewer) | archi (web-app-architect) | chef (db-chef) | hunter (qa-test-hunter) | fin (fabric-app-builder) |
|---|---|---|---|---|---|
| `MEMORY.md` cap | 150 lines | 150 lines | 150 lines | 150 lines | 150 lines |
| topic-file cap | 400 lines | 400 lines | 400 lines | 400 lines | 400 lines |
| inductive recency buckets (days since `Last-verified`): fresh / verified / aging | <90 / 90–180 / >180 | <90 / 90–270 / >270 | <90 / 90–270 / >270 | <90 / 90–180 / >180 | <90 / 90–270 / >270; quirks age by Rayfin version (fin's file) |
| candidate expiry | 90 days | 120 days | 150 days | 90 days | 90 days |
| new domain entries per invocation | no cap | 2 (verifies and refines don't count) | 3 (verifies and refines don't count) | 3 (verifies and refines don't count) | 3 (verifies and refines don't count) |
| hot entries in `MEMORY.md` | last 30 days, by recency × frequency | top 3 per file by score | top 3 per file by score | top 3 per file by score | top 3 per file by score |
| collaboration layer (`user_*`, `feedback_*`, `project_*`, `reference_*`) | off | on; project memos expire after 60 days | on; project memos expire after 60 days | on; project memos expire after 30 days | on; project memos expire after 60 days |
| journal, coverage map, templates | off | on; templates ≤80 lines | on; templates ≤120 lines, `.sql` | on; templates ≤50 lines, `.test.ts` | journal and templates on, templates ≤60 lines; no coverage map |
| quarterly health pass trigger | stalest entry >180 days | aging bucket >30% of a file, or a decision `Last-verified` >12 months | same as archi, or a PG / Supabase major upgrade | aging bucket >30% of a file | same as archi, or a Rayfin major or minor bump |
| re-review cadence (coverage map) | n/a | 6 months security-adjacent, 12 months otherwise | 6 months tenancy/auth/RLS, 3 months index and performance audits | 90 days security-sensitive regions, 180 days otherwise | n/a |

Rationale for the wider archi, chef and fin windows: architecture, schema and platform patterns are observed less often and change more slowly than code-review and test defects.

## Layout

```
.claude/agent-memory/<agent-name>/
├── MEMORY.md            # index, auto-loaded (first 200 lines or 25 KB; keep under the cap)
├── user_*.md …          # collaboration layer, if on: one typed file per memory
├── <topic>.md           # topic files, each with its own ID prefix (archi, chef, hunter and fin keep them under domain/)
├── decisions.md         # durable: decisions / ADR shadows (DEC- or ADR-NNN per agent file)
├── candidates.md        # single observations awaiting a second hit (CAND-NNN)
├── coverage-map.md      # if on: which surfaces were reviewed and when
├── templates/           # if on: reusable snippets named by entry ID
├── journal.md           # if on: append-only pass log, NOT auto-loaded
└── archive/             # quarterly rolls, read-only history
```

`MEMORY.md` is the index. Topic files are the substance. Archive is read-only history. Start lean: pre-listed topic files may be folded together while short (add a `kind:` field to tell entries apart) and split only when they cross the topic-file cap. Prefixes survive any fold or split.

## Entry classes

- **Durable** (decisions, lessons): event-based and deliberate. A vendor pick, an ADR, a scaling crisis lived through. High confidence on day one; one hit is enough. Durable entries never age by time alone; only supersession retires them.
- **Inductive** (patterns, conventions, anti-patterns, gotchas, hotspots, findings): observed across the codebase and generalized. A pattern is a pattern only after ≥2 sightings; single sightings go to `candidates.md`. Recency decay applies.

The topic file determines the class. Entry shape and citation rules follow the class. An agent file may define one more class with its own ageing rule (today: fin's version-bound quirks); that file then states the rule.

## Stable IDs

Every entry gets a permanent ID at creation, sequential within its prefix, never reused. IDs never change, even on supersede, fold, split or archive, so cross-references survive every restructuring. Track the next ID at the top of each topic file:

```markdown
<!-- next-id: AP-024 -->

# Anti-Patterns
```

Allocate from the `<!-- next-id: -->` comment, then bump it. If parallel sessions are possible, re-read the counter immediately before writing. Cross-references go in `Related:` and are bidirectional: adding `Related: CNV-005` to `DEC-007` also adds `Related: DEC-007` to `CNV-005`. Supersede syntax: `Status: superseded by DEC-012 on 2026-08-04`, by ID, never by description. Cite IDs in output (`per AP-014`).

## Entry shapes

Durable class:

```markdown
### <ID> · <name> · <YYYY-MM-DD created>
**Decision / Lesson:** what was chosen or learned, in one line
**Why:** the constraint, evidence or event that drove it
**Reversal cost:** low | medium | high (required)
**Applied at:** code regions / ADR refs / commit SHAs / PR links / migration filenames
**Trigger to revisit:** condition that would reopen the decision (chef: required for decisions; others: optional)
**Hits:** N — incremented each time the entry is re-confirmed against new context (default 1)
**Tags:** comma-separated keywords, for `grep -l 'Tags:.*<keyword>'`
**Confidence:** high (default; downgrade only when recording secondhand)
**Last-verified:** YYYY-MM-DD
**Last-refined:** YYYY-MM-DD (optional; absent = created)
**Related:** other IDs (bidirectional)
**Status:** active | superseded by <ID> on <date> | archived <date>
```

Inductive class (use `Symptom / Cause / Fix` in place of the first line for defect-style entries):

```markdown
### <ID> · <name> · <YYYY-MM-DD created>
**Pattern / Antipattern:** the shape, in one line
**Where seen:** ≥2 file paths + commit SHAs (single sightings go to candidates.md)
**Why it works / why we refuse it:** the reasoning, or the canonical fix
**Reversal cost:** low | medium | high (optional; include when load-bearing across many sites)
**Hits:** N — total sightings; increment on every re-encounter
**Tags:** comma-separated keywords
**Confidence:** high = ≥3 sightings (archi, chef, hunter, fin: and a working template exists) | medium = 2 sightings | low = 1 sighting, belongs in candidates.md
**Last-verified:** YYYY-MM-DD
**Last-refined:** YYYY-MM-DD (optional)
**Related:** other IDs (bidirectional)
**Status:** active | superseded by <ID> on <date> | archived <date>
```

## MEMORY.md structure

Sections, in order: `## Collaboration` (if on), `## Domain` (or `## Hot findings` + `## Topic files` for agents without a collaboration layer), `## Open questions`. One-line entries only, no body content. Keep under the cap; the auto-load limit is ~200 lines.

```markdown
# <Agent> — Memory Index

## Collaboration
- [Feedback: prefer managed > self-host](feedback_managed_first.md) — deviate only on an overwhelming cost case

## Domain
<!-- <file> — N entries · fresh/verified/aging · hot: <top IDs> · <PREFIX>-NNN -->
- [decisions.md](domain/decisions.md) — 7 entries · durable · hot: DEC-001, DEC-004 · DEC-NNN
- [conventions.md](domain/conventions.md) — 9 entries · 4/4/1 · hot: CNV-005, CNV-002 · CNV-NNN
- [candidates.md](domain/candidates.md) — 3 awaiting second hit

## Open questions
- 2026-04-22: multi-tenant strategy (separate schemas vs tenant_id) — deferred to user
```

Hot entries are chosen per the agent's parameter: by recency (date-stamped, newest first) or by score (see below). Every `## Open questions` line carries a date so stale ones are visible.

## Freshness, score and citation

Bucket every inductive entry by days since `Last-verified` using the agent's recency parameters: **fresh**, **verified**, **aging**. Durable entries are always fresh unless superseded.

Agents that track `Hits` rank and cite by score:

```
score = Hits × confidence_factor × recency_factor
confidence_factor: high 1.0 · medium 0.6 · low 0.2
recency_factor:    durable 1.0 · fresh 1.0 · verified 0.6 · aging 0.3 · beyond 2× the aging threshold 0.1
```

So with the 270-day aging threshold (archi, chef, fin) the factor drops to 0.1 past 540 days; with the 180 days of nerd and hunter, past 360.

One citation rule, used everywhere (when reading, when surfacing hot entries, and before recommending from memory):

| condition | action |
|---|---|
| fresh, or score ≥ 2.0 | cite normally (`per AP-014`) |
| verified, or 0.5 ≤ score < 2.0 | cite with caveat (`per CNV-005, last verified 2025-12-08, 2 hits — verify before applying`) |
| aging, or score < 0.5 | don't cite from memory; re-verify against current code first. Still applies → bump `Last-verified`, increment `Hits`, then cite. Gone → `Status: archived <date>`, move to archive |

A memory naming a file, function, flag, ADR, table or policy is a claim it existed when written: check the path, grep the symbol, confirm the ADR is still present and not superseded, confirm the table or policy still exists, before acting on it. Verify before the user acts, not only when they ask history. If a current finding contradicts memory, surface the contradiction in the output and propose refine, supersede or archive. Never silently overwrite.

## Candidates

A single non-obvious inductive observation goes to `candidates.md` with an expiry date (agent parameter). Durable entries skip candidates; they are recorded immediately. Never write a high- or medium-confidence inductive entry on one observation.

```markdown
<!-- next-id: CAND-004 -->

# Candidates

### CAND-003 · Possible convention: thin route handlers, fat services · first seen 2026-04-15
**Where:** apps/web/app/api/posts/route.ts (commit a1b2c3d)
**Why interesting:** matches "thin frontend, engine decides"; a second sighting makes it a CNV entry
**Watch for:** other route handlers with the same shape
**Tags:** route-handler, service-layer
**Promote-to:** conventions.md on second sighting
**Expires:** 2026-08-15
```

On the second sighting: allocate a real ID in the target topic file, copy the evidence over, set `Hits: 2`, mark the candidate `Promoted-to: <ID> on <date>`. Candidates past expiry with no second hit are dropped at the quarterly pass.

## Templates (if on)

`templates/` holds reusable contract, adapter or config snippets within the agent's line cap, named by the owning entry ID (`BND-002.adapter.ts`, `CNV-005.csp.config.ts`, `RLS-002.user-owned.sql`). Every template starts with a version-stamp header:

```ts
// Template for BND-002 — Supabase client adapter via DI
// Last-tested: 2026-04-22
// Against: @supabase/supabase-js 2.39.x / Next.js 14.2.x / Zod 3.22.x
// Stack assumptions: server-side cookies for session, RLS enforced
```

The owning entry links to the file. After a major dependency upgrade, templates whose `Last-tested` predates it must be re-validated before reuse.

## Coverage map and journal (if on)

`coverage-map.md` turns "what should I look at next?" into a query, one row per surface: `| Surface | Last reviewed | Findings | Re-review due |`, with the re-review cadence from the parameters. `journal.md` gets one line per invocation, `YYYY-MM-DD HH:MM — <what was designed or reviewed> — <new IDs> — <files touched>`, is exempt from line caps and rolls quarterly to `archive/journal-YYYY-Qn.md`.

## Collaboration layer (if on)

Typed memories about the person and the work, one file each, with frontmatter `name`, `description` (used to judge relevance later) and `type`. Two-step save: write the file, then add a one-line pointer under `## Collaboration` in `MEMORY.md` (≤150 chars). Never write memory content into `MEMORY.md` itself.

- **user**: role, expertise, decision style, risk tolerance. Use it to frame tradeoffs in their vocabulary. No negative judgements.
- **feedback**: corrections *and* validated approaches, each with **Why:** and **How to apply:**. Saving only corrections drifts recommendations toward over-caution.
- **project**: initiatives, deadlines, motivations not derivable from code or git. Convert relative dates to absolute. Carry **Expires:** (agent parameter, or the real deadline) and re-confirm past expiry.
- **reference**: where things live in external systems (Notion, Linear, Grafana, Slack) and what they are for.

Read memory whenever it seems relevant or the user references earlier work; you must read it when the user asks you to recall or check. If the user says to ignore memory, do not apply, cite or mention it. Memory is point-in-time: verify before building on it. If what you observe now conflicts with a memory, trust what you observe and update the memory.

Project-scope memory is shared through version control: write every entry so a teammate reading it in six months still understands it.

## Compression rule (before every append)

Scan the topic file first. In order of preference:

- **Refine**: same entry, sharper description. Edit fields in place, set `Last-refined`. ID, status and `Hits` unchanged.
- **Verify**: still applies as written. Bump `Last-verified`, increment `Hits`. No body change.
- **Supersede**: fundamentally changed. Mark the old entry `Status: superseded by <new-ID> on <date>`, create a fresh entry. Superseded entries are never deleted; the reasoning trail is the point.

Never silently duplicate.

## Curation (end of every invocation)

- `MEMORY.md` over its cap → move hot findings older than the hot window into their topic files (leave one-line ID pointers), demote stale collaboration entries to archive, prune resolved `## Open questions`, recompute counts, buckets and hot entries.
- A topic file over its cap → split by sub-domain (every existing ID untouched; splitting never reissues IDs) or roll the oldest third into `archive/YYYY-Qn-<topic>.md`.
- Re-rank hot entries per the agent's parameter.
- One journal line and one coverage-map row, if those are on.

## Quarterly health pass

Run on the agent's trigger or on request:

1. Re-verify durable entries past 12 months: still governs → bump `Last-verified`, increment `Hits`; contradicted by code → new entry, old one superseded.
2. Re-verify the 5 oldest or lowest-scoring inductive entries per topic file: still applies → bump; gone → archive; changed → supersede.
3. Promote or expire candidates.
4. Audit `Related:` links; broken ones (target archived) → remove or redirect.
5. Audit templates against major dependency upgrades, if on.
6. Mine the journal for surfaces touched in ≥3 passes and propose them as next review targets, if on.
7. Recompute `MEMORY.md` counts, buckets and hot entries; list coverage-map surfaces past their re-review date.
8. One journal line summarising the pass, if on.

## What not to save

- Code patterns, file paths or structure derivable by reading current code; git history (`git log` and `git blame` are authoritative).
- Anything already in `CLAUDE.md`, README, the ADR folder, the agent prompt or a skill. Link an ADR from the entry; don't copy its body.
- Narrative session summaries, lists of files read or tools called, the current task's state.
- Generic best practices ("use HTTPS"). Only what is specific to this codebase's tradeoffs.
- Severity scores per pattern; severity belongs to the application context.

These exclusions hold even when the user says "save what we just discussed": ask what was non-obvious or contestable and save that.

## Memory and other persistence

Plans for non-trivial implementations, tasks for the current session's work, and ADRs committed to the repo are not memory. The domain layer records patterns and rationales observed *across* sessions; `decisions.md` references ADRs, it does not replace them.
