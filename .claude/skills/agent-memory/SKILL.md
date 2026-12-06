---
name: agent-memory
description: >
  How an agent keeps its own small project memory under `.claude/agent-memory/{agent}/`. Use at the start of a task to read
  that memory, before the final reply to update it, and whenever the user says "remember", "what do you know about this
  project", "check your memory" or "update memory". Also use when a memory file is over its cap, when a note contradicts
  the code, or when deciding whether a fact belongs in agent memory, Optima, the ADD or `.log/`.
metadata:
  version: "0.1.0"
---

# Agent memory

Each agent keeps one small memory of **this project, as seen from its own job**. It is a prediction: every line claims that a later session will need it and can rely on it without re-checking. Write only lines that pass that test.

## What goes where

| Kind of knowledge | Home | Written by |
|---|---|---|
| A fact about this project that this agent needs again (names, conventions, waivers, baselines, open threads) | `.claude/agent-memory/<agent>/MEMORY.md` | the agent |
| A lesson that would hold in another project (gotcha, oops, aha) | Optima (`optima` skill) | the agent, at the moment of discovery |
| What the system is and how it works now | `docs/ADD/add.md`, `docs/ADD/features/`, `docs/ADR/` | whoever changes the system |
| What was asked, done and planned | `.log/coms`, `.log/daily`, `.log/plan`, `.log/backlog.md` | the main session |

Never copy between homes. Link instead: an ADR id, a spec path, an Optima id.

## Every task

1. **Read** `MEMORY.md` before touching anything. Open a topic file only when its index line matches the task.
2. **Trust, then check.** A line that names a file, table, measure, flag or setting is a claim that it existed when written. Check it before acting on it. If it is wrong, fix the line now and say so in the reply.
3. **Write before the final reply.** Update the sections that changed. Replace lines; do not append a diary.
4. **Stay under the cap.** `MEMORY.md` is at most 150 lines. Over the cap, move detail to a topic file and leave one index line.

## Two layouts

- **Nano card (default).** One `MEMORY.md` with four fixed sections: project card, hot facts, open threads, last session. Use this unless the agent's own file says otherwise.
- **Full protocol (opt-in).** Stable ids, candidates, scoring, journals, coverage maps and a quarterly pass. Only for agents whose file turns it on (today: nerd, archi, chef, hunter, fin).

## What an agent file must state

Keep the procedure here and only this contract in the agent file:

- its memory directory and which layout it uses;
- what it captures (three to six bullet points, in its own domain terms);
- the Optima areas it reads at start and logs to.

## What not to save

- Anything the code, the model files, git history, `CLAUDE.md`, the ADD or a skill already states.
- Session narrative, lists of files read, the state of the current task.
- Generic good practice. Only what is specific to this project.
- Secrets, tokens, tenant or workspace ids, personal data.
- A rule to "record only failures". Record what worked as well: a memory of corrections alone makes an agent over-cautious.

## Upkeep by dreamer

The `dreamer` agent rewrites these files after a day close: it checks notes against the logs, merges repeats, moves stale lines to `archive/` and brings each file back under its cap. Agents should therefore write short, checkable lines with a date where the fact can change. Dreamer never deletes; it archives. An agent that finds its memory changed should read the latest `.log/dreams/dream-*.md` for the reason.

## Which reference to read

| Task | File |
|---|---|
| Nano card: layout and rules | [references/nano-card.md](references/nano-card.md) |
| Full protocol: procedure | [references/protocol.md](references/protocol.md) |
