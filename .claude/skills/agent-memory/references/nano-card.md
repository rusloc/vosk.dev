# Nano card layout

One file, `.claude/agent-memory/<agent>/MEMORY.md`, at most 150 lines. Four sections, in this order, and no others. Every line is one fact. Add `(YYYY-MM-DD)` to any fact that can change.

```markdown
# <agent>: memory of <project>

## Project card
<!-- 10 to 25 lines. What this agent must know to start work without asking. Edited in place. -->
- Stack: ...
- Environments: dev / test / prod names and where they live (names only, no ids or secrets)
- Conventions this project follows that differ from the skill's defaults: ...
- Tools that work here: exact commands, paths to scripts
- Owner of adjacent work: which agent handles what this agent must not touch

## Hot facts
<!-- At most 40 lines. Things that were costly to find out and are needed often. Newest first. -->
- (2026-12-04) fact, and where it is recorded (ADR-0007, O-0012, spec path)

## Open threads
<!-- At most 20 lines. Unfinished work and unanswered questions that belong to this agent. Remove when closed. -->
- (2026-12-04) what is open, what is blocking it, who answers

## Last session
<!-- At most 10 lines. Replaced every task, never appended. -->
- Date, what was asked, what was delivered, what to check first next time
```

## Rules

- **Replace, do not append.** `Last session` is overwritten. A hot fact that changed is edited, not followed by a second line.
- **Waivers are hot facts.** When the user rejects a finding or accepts a risk on purpose, record it with the date and the reason, and do not raise it again unless the reason stops holding.
- **Baselines are hot facts.** Numbers from the last measured run (row counts, refresh time, bundle size, benchmark score) go here with their date, so the next run can report the change.
- **Topic files.** When one subject needs more than about 15 lines, move it to `<topic>.md` beside `MEMORY.md` and leave one line: `- [topic](topic.md): what is in it`. A topic file is at most 400 lines.
- **Archive.** Lines removed for age go to `archive/YYYY-MM.md`, one line each, with the date removed. Nothing is deleted.
- **One writer.** Only the owning agent and dreamer write to this directory. Another agent that needs a fact recorded here says so in its reply.
- **First run.** If the directory does not exist, create it with an empty card and fill the project card from `CLAUDE.md` and the ADD headers. Do not interview the user for it.
