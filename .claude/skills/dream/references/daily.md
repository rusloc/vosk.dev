# Daily dream

Runs once per closed day, in the project. Budget: about 40k tokens. Output: one report of at most 60 lines.

## 1. Worklist

Run `dream.py daily`. Read the whole output. Note which days are owed (`## Due`).

Stop early and write a "quiet" report (see [report.md](report.md)) when all of these hold: no new friction signals, no repeat candidates, no Optima entry touched, no memory file over its cap.

When more than one day is owed, dream them together in one report whose header lists every date covered. Days older than a week get one catch-up paragraph in total.

## 2. Log scans (two readers, in parallel)

Start **two** `dream-scout` agents (Sonnet) in the same step, so they run at the same time. Give each the owed dates and one scan kind:

| Scout | Prompt | Returns |
|---|---|---|
| daily | `Scan: daily` / `Dates: ...` / `Project: ...` | issues, blockers, `CAND-NNN` candidates, carried-over items, themes on two or more days |
| coms | `Scan: coms` / `Dates: ...` / `Project: ...` | the user's corrections, repeated asks, restated rules, reported breakage and rework |

Wait for both. A scout that fails is retried once; if it fails again, note `scout <kind>: not run` in the report and go on with the other.

**Merge the two digests yourself** into one working list before step 3:

1. Match by date and object. A daily issue and a coms correction about the same thing on the same day are one item with two pieces of evidence.
2. Mark each item with its sources: `daily`, `coms` or both. An item in both is stronger than one in either.
3. Keep what only coms shows. A correction that never reached the daily is exactly what the daily under-reports; do not drop it for lack of a daily entry.
4. Join the two "Repeats" lists. The same theme in both lists is one repeat; add up its dates.
5. Drop nothing silently. An item you set aside as noise gets one line in the report's `Repeats` section as `set aside: <why>` only if it appeared on two or more days.

If you cannot spawn agents, do a narrow read yourself: the first 10 lines of the last 14 dailies, the issue and blocker sections of the owed days, and a Grep of the owed coms files for correction words, reading only the matching entries.

## 3. Repeated mistakes

Follow [patterns.md](patterns.md). Inputs: the script's repeat candidates and user corrections, the merged scout list from step 2, and the Optima entries touched recently (the `## Optima` section names the agent that logged each). Update the register `.log/dreams/patterns.md`.

## 4. Agent memory

For each folder under `.claude/agent-memory/` that the worklist flags, or whose agent worked today:

1. **Check.** For every line that is dated, volatile or was written today, find its support in the day's daily or coms file. Open a coms body only to check a specific claim. Unsupported and wrong → correct it, and say so in the report with the evidence. Unsupported and unknowable → leave it and add `(unverified)`.
2. **Merge.** Two lines stating one fact become one.
3. **Trim.** A closed open-thread, a superseded hot fact and anything older than 90 days that nothing referred to since move to `archive/YYYY-MM.md`.
4. **Promote or demote.** A fact that was needed in three sessions moves up into the project card. A project-card line nobody used in 60 days moves down to a topic file.
5. **Cap.** Bring `MEMORY.md` under 150 lines by moving detail to topic files, never by deleting.
6. **Lift.** A line that would hold in another project is a lesson, not a project fact. Add it to Optima as `suspected` with `--agent dreamer`, strip the names, and replace the memory line with the Optima id.

Do not rewrite a file that passes. Leave the agent's own wording alone where it is short and true.

## 5. Optima

- An entry whose finding showed up again today (in the friction ledger, the scout digest or a memory line): `optima.py confirm <id> --evidence "..."`.
- A `suspected` entry older than 60 days: test it if a cheap check exists, else list it under "For USER" once.
- An entry contradicted by today's evidence: `retire` with the reason.
- A confirmed general entry that is not yet in a skill: it becomes a proposal in the weekly pass. Do not promote in a daily dream.
- Run `optima.py check` last.

## 6. Contradictions

List, do not resolve: an agent memory line that disagrees with `CLAUDE.md`, with the ADD or with another agent's memory. One line each, with both sources.

## 7. Report and hand-off

Write `.log/dreams/dream-{date}.md` using [report.md](report.md). Then add one line to the next plan file, under its nano header:

```
dream: {gist in at most 20 words} -> .log/dreams/dream-{date}.md
```

If the plan file for the next day does not exist yet, put the line in the report's `For USER` section instead. Never create or restructure a plan file.

If this is the first dream of the ISO week (`weekly pass: OWED` in the worklist), continue with [weekly.md](weekly.md).
