# Dream report

Path: `.log/dreams/dream-{YYYY-MM-DD}.md` (daily), `.log/dreams/weekly-{YYYY}-W{WW}.md` (weekly), `<kit>/.kit/dreams/kit-dream-{YYYY-MM-DD}.md` (kit). At most 60 lines. Facts and pointers, no narrative. Omit a section that is empty.

```markdown
---
kind: daily            # daily | weekly | kit
covers: 2026-12-03, 2026-12-04
status: done           # done | quiet | partial
gist: one line, at most 20 words: the one thing tomorrow's session should know
numbers: repeats-open 2 · came-back 0 · memory-over-cap 0 · optima +1 ~2 -0 · proposals 1 · cost/day 3.10
---

## Repeats
- P-004 NEW | <what goes wrong> | 3 sessions, 2 days | cause: skill | fix: proposal 2026-12-04-pg-sql-dev-fix-1
- P-002 CAME BACK | <what> | rule was in agent memory, not read by the subagent | moved up: agent file proposal
- P-001 resolved (30 days clean)

## Memory
- bip: 162 -> 141 lines; 9 archived; 1 corrected: "refresh runs at 02:00" was 04:00 (daily-2026-12-03, Issues)
- ginee: unchanged

## Optima
- added O-0052 (suspected, de) · confirmed O-0031 · retired O-0007: <why>
- promote candidates: O-0031, O-0044 -> weekly

## Proposals
- <file name> | <target> | one line

## Contradictions
- chef memory says pooling is on; ADD §4 says off

## For USER
- at most three lines: decisions only the user can make
```

## Rules

- `status: quiet` reports have only the header and one line: `Nothing to consolidate.`
- `status: partial` names what was skipped and why (no Python, no transcripts, budget).
- `numbers:` uses the same keys every time, so trends can be read across files with a grep.
- Every correction to a memory names the evidence file.
- "For USER" is for decisions, not for information.
- The weekly report adds one section, `## Skills`, with at most ten lines: the worst flags and the usage outliers. The kit report replaces Memory and Optima with `## Applied`, `## Waiting for approval` and `## Freshness`.
