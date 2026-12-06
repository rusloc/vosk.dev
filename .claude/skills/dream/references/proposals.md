# Proposals and the kit inbox

A proposal is one change to one skill, agent or rule file, written so that someone with no context can apply it or reject it in a minute.

## Where it goes

- Kit reachable (`AI_KIT_DIR` is set, or `--kit` was given, and `<kit>/.kit/inbox/` exists): write it there.
- Kit not reachable: write it to `.log/dreams/proposals/` in the project and say so in the report. It travels with the next manual copy.

File name: `{YYYY-MM-DD}-{target-skill-or-agent}-{kind}-{n}.md`. No project name in the file name.

## Format

```markdown
---
target: fabric-data-pipelines/references/incremental-load.md
kind: add            # add | fix | slim | gap | agent | rule | harness | lessons
class: meaning       # mechanical | meaning
evidence: O-0031, O-0044, P-007; seen in 3 sessions on 2 days
source: project-alias-or-unnamed
risk: low            # low | medium | high, with one clause why if not low
status: proposed
---

## Problem
One or two sentences: what went wrong or what is missing, in general terms.

## Change
The exact text. For an edit: the lines to replace and the replacement. For an addition: the block and the heading it goes under.

## Why here
Which layer of the ladder this is, and why a lower layer would not prevent the repeat.

## Check
How to tell the change worked: an eval task, a command, or the pattern id that should stop recurring.
```

## Rules

- **One change per file.** Two changes to one skill are two proposals.
- **Exact text, not advice.** "Tighten the section on X" is not a proposal.
- **No names.** No client, tenant, workspace, table, column or person names, and no ids. Replace them with roles ("the fact table", "the finance workspace"). `source:` is the alias from the project's `CLAUDE.md` line `kit-alias: <alias>`, or `unnamed`.
- **Evidence or nothing.** Every proposal cites an Optima id, a pattern id or a number from the worklist.
- **Size.** At most 60 lines. Longer means it is more than one change.
- **`CLAUDE.md` and harness proposals** (`kind: rule`, `kind: harness`) stay in the project: put them in `.log/dreams/proposals/` and list them under "For USER". They are the user's to apply. Send a copy to the kit only when the rule belongs in `CLAUDE-template.md`.
- **Do not repeat.** Before writing, list the inbox and `inbox/rejected/`. A rejected proposal is not sent again unless new evidence exists; then cite the rejection.
