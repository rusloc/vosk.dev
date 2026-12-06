# Weekly pass

The daily dream looks after memory. The weekly pass looks after skills and agents. It runs in two places with different rights.

## In a project (first dream of each ISO week)

Budget: about 150k tokens on Opus; skip the cost steps before the lesson steps if it runs short. The project's skills are copies of the kit's, so nothing is edited here: every finding becomes a proposal for the kit. A change made in the project copy would be lost at the next sync.

1. Run `dream.py weekly`. The extra section is `## Skills`: a table of size and use per skill, flags, and freshness.
2. **Lessons to skills.** For each "promote candidates" line in `## Optima`, read the entries (`optima.py find --area <area> --full`) and the mapped skill's entry file. If the skill does not already say it, write a proposal of kind `add` with the exact text and the reference file it belongs in. If the skill contradicts the entry, kind `fix`.
3. **Gaps.** Two or more `oops` entries in one area within 30 days, or a pattern in the register whose cause layer is "skill", is a proposal of kind `gap`.
4. **Cost.** For a skill that was used this month:
   - entry file over 150 lines → kind `slim`: name the sections to move into references;
   - a reference read in every session that uses the skill → propose folding its key lines into the entry file;
   - a reference never read in 30 days while the skill was used → propose removing its pointer or merging the file.
   A skill not used at all in 30 days gets one line in the report, not a proposal. Not used here may mean used elsewhere.
5. **Duplicates and broken links** from the flags → kind `fix`, one proposal per skill.
6. **Agents.** An agent whose `skills:` names a missing skill, an agent never spawned in 30 days while its domain had work, or two agents doing each other's work → kind `agent`.
7. **Lessons from a local Optima.** If `optima.py paths` shows the Optima file inside the project (no shared file), export this week's general entries (`optima.py export --since <monday>`) into one proposal of kind `lessons`.
8. Write `.log/dreams/weekly-{year}-W{week}.md` using [report.md](report.md). Its existence marks the week as done.

Do not check freshness against the web in a project. That is the kit's job, so each page is fetched once, not once per project.

## In the kit

The kit is the folder that holds `.kit/`. It is the source of truth for skills and agents. Three jobs, in this order.

### 1. Inbox

1. List `.kit/inbox/*.md`. Read each proposal's frontmatter first.
2. Merge proposals that ask for the same change. The same proposal from two projects is strong evidence; say so.
3. Sort into **mechanical** (dead link, renamed file, a `verified:` stamp, a typo, moving text unchanged into a reference) and **meaning** (anything that changes what an agent will do).
4. Apply mechanical changes. For meaning changes, write the list to `.kit/dreams/kit-dream-{date}.md` and stop for the user. Unattended, stop here.
5. When the user approves ("apply kit dream", or a list of ids):
   - make the change in the skill or agent file;
   - if the skill has an `evals/` folder, run its tasks with the `skill-creator` skill before and after; keep the change only if the pass rate holds and tokens do not rise;
   - bump `metadata.version` in the skill;
   - `optima.py promote <id> --to "<skill>/<file>"` for each Optima entry the change absorbed;
   - add one line to `.kit/CHANGELOG.md`: date, skill, version, what changed, source proposals;
   - move the proposal to `.kit/inbox/done/`. A rejected one moves to `.kit/inbox/rejected/` with one line saying why.

### 2. Freshness

1. `dream.py skills` lists reference files past their re-check date, most overdue first. Take at most five per run.
2. For each: fetch the URLs in its `sources:` and compare the page with the claims in the file. Fetch only those URLs. Send nothing from the kit or from any project.
3. Unchanged → set `verified:` to today. That is mechanical.
4. Changed → write the exact difference as a meaning change into the kit dream file. Do not edit the reference.
5. A source that no longer exists → flag it; do not guess a replacement.
6. A reference with no stamp: add `verified:` and `volatility:` only after checking it once. See [skill-metadata.md](skill-metadata.md). At most five new stamps per run, starting with the most used skills.

### 3. Kit health

Run `dream.py scan` and `dream.py skills` in the kit. Broken agent-to-skill links, skills that do not load, name mismatches and entry files over the cap go into the kit dream file as a ranked list. Fix the mechanical ones.

Write `.kit/dreams/kit-dream-{date}.md`.

## After the kit changes

Projects pick the changes up through the sync tool, which the user runs:

```
python <kit>/tools/kit-sync/kit_sync.py status --project <project>     # what differs
python <kit>/tools/kit-sync/kit_sync.py pull   --project <project>     # show; add --apply to copy
```

Dreamer never runs the sync with `--apply`.
