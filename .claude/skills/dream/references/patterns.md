# Repeated mistakes across sessions

One bad day is noise. The same mistake on two days is a missing rule. The same mistake after the rule was written means the rule sits in the wrong place or says the wrong thing. This file is the method for telling these apart and acting on them.

## Four sources

| Source | Catches | Blind spot |
|---|---|---|
| `dream.py patterns` (friction ledger mined from session transcripts) | what really happened: failed commands, denied calls, identical calls repeated, the user's corrections and interrupts | does not know why |
| `dream-scout` digest of `.log/daily` | themes the main session wrote down: issues, blockers, `CAND-NNN` | written by the agents, so their own mistakes are under-reported |
| `dream-scout` digest of `.log/coms` | the user's own words: corrections, repeated asks, rules restated, breakage reported | long and noisy; needs the daily to tell what an item was about |
| Optima entries (`oops`, `gotcha`) by agent | mistakes an agent noticed itself, with a rule | only what was noticed |

A pattern is real when two sources agree, or when one source shows it on two or more days.

## Steps

1. **Take the script's repeat candidates as they are.** Each has a signature, day and session counts, and a sample.
2. **Cluster the user corrections by meaning.** The script lists them raw. Group those that complain about the same behaviour ("ran git when told not to", "edited before reading", "answered from memory"). A cluster of two or more on different days is a pattern.
3. **Match against the register.** Open `.log/dreams/patterns.md`. A candidate that matches an existing line updates it; otherwise it gets the next id.
4. **Find the cause layer.** Ask in this order, and stop at the first yes:
   1. Did the agent lack a project fact? (wrong path, wrong environment name, unknown convention)
   2. Did it lack a lesson that exists in Optima but was not read or not matched? (wrong area, vague title)
   3. Is the skill silent, wrong or out of date on this point?
   4. Does the agent file allow or invite the behaviour? (missing tool, missing rule, wrong scope)
   5. Is it a project-wide rule that nobody was told? (`CLAUDE.md`)
   6. Is it the harness? (a permission that is always denied, a tool that always fails here)
5. **Place the fix at that layer**, using the ladder below.
6. **Record** the pattern line and, in the report, what was done.

## The ladder: where a fix goes

| Cause layer | Fix | Who applies it |
|---|---|---|
| 1. Project fact | a hot fact in the agent's `MEMORY.md` | dreamer, now |
| 2. Lesson not found | sharpen the Optima entry's title or area, or add the entry | dreamer, now |
| 3. Skill | proposal to the kit inbox with the exact text | the kit, after approval |
| 4. Agent file | proposal | the user |
| 5. `CLAUDE.md` | proposal; last resort, because it loads into every session | the user |
| 6. Harness | proposal: a permission rule, a hook, an MCP fix | the user |

Use the lowest layer that prevents the repeat. Do not write the same rule at two layers.

## The register: `.log/dreams/patterns.md`

One line per pattern, in this exact shape, because `dream.py` reads it:

```
- P-003 | sig: <signature copied from the worklist, or a short slug for a correction cluster> | status: ruled | since: 2026-12-04 | <what goes wrong> -> <fix and where it was put>
```

| Status | Meaning | `since` is the date |
|---|---|---|
| `open` | seen, cause or fix not settled | first seen |
| `ruled` | a fix was written at some layer | the fix was written |
| `resolved` | 30 days with no new hit after the fix | it was resolved |
| `wontfix` | the user accepted it | the user decided |

Rules:

- When the script prints **CAME BACK AFTER RULE**, the fix failed. Do not write the rule again louder. Go one layer up the ladder, or find out why the rule was not read (never loaded, too long, contradicted elsewhere), and say which in the report. Set `since` to today.
- A `ruled` pattern with no hit for 30 days becomes `resolved`. Resolved lines older than 90 days move to `.log/dreams/archive/patterns-YYYY.md`.
- Keep the register under 60 lines.
- A pattern seen in two or more projects belongs in the kit: send a proposal even if the local fix worked.

## What is not a pattern

- A tool error that the agent fixed on the next call and that never recurs.
- A user changing their mind. Only count a correction when the earlier instruction or a written rule already covered it.
- A failing external service. List it once under "For USER" if it lasts more than two days.
