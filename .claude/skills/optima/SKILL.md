---
name: optima
description: >
  This skill should be used by every agent at the start and end of a task, in any work area (web, database, data engineering, DWH,
  Power BI, Fabric, Foundry, automation, QA, architecture, design specs), and whenever something surprising is learned during it.
  It keeps two stores: "memory" (project facts and work done) and "Optima" (field knowledge: gotcha,
  oops and aha findings from real data and tasks). Trigger on "check memory", "what did we learn", "log this finding", "add to optima",
  "gotcha", "oops", "aha", "remember this for next time", or when a result contradicts the docs, the playbook or expectations.
metadata:
  version: "0.3.0"
---

# Optima: memory and field knowledge

Two plain Markdown stores, read at the start of every task and updated before it ends. Both are required: a task is not finished until they are current.

| Store | Holds | Scope | Changes |
|---|---|---|---|
| **memory** (`memory.md`) | Project facts and work done: tenant, workspaces, agents, sources, benchmarks, decisions, open items, work log | One project or repo | Sections edited in place; work log appended |
| **Optima** (`optima.md`) | Tricky things learned on real data and tasks: **gotcha**, **oops**, **aha** | General, reusable across projects | Entries added, confirmed or retired; never rewritten |

A project fact ("the prod agent uses view v_orders") goes to memory. A lesson that would help on another project ("a 100-column table made NL2SQL select 60 columns until a narrow view replaced it") goes to Optima.

## Where the stores live

- Default: `.optima/` in the project root (`.optima/memory.md`, `.optima/optima.md`). A project that already has `.aid/` keeps using it. Commit the folder with the repo.
- An agent with its own agent memory (`.claude/agent-memory/<agent>/MEMORY.md`) keeps project facts there and uses only the `log` line of `memory.md`. See the `agent-memory` skill.
- Persistence is only as good as the folder. In a session with no project folder or repo, the stores last for that session; say so in the final report.

## The tool

`scripts/optima.py` (standard library only), run from the project root:

```
optima.py start                      # create if missing, print memory and the active Optima digest
optima.py find [terms] [--area A] [--kind K] [--full]
optima.py add --kind gotcha|oops|aha --area A --title "..." --finding "..." --do "..." [--evidence "..."] [--status confirmed] [--scope project]
optima.py confirm O-0007 [--evidence "..."]
optima.py retire O-0007 --why "..."
optima.py log "what was done and the result"
optima.py check
optima.py export [--since YYYY-MM-DD] [--status S] [--area A] [--kind K]   # JSON, read by dreamer
optima.py promote O-0007 --to "<skill>/references/<file>.md"            # dreamer only, after the lesson is in the skill
```

Add `--agent <name>` to `add` (or set `OPTIMA_AGENT`) so the entry records who logged it.

Areas, by work scope: `web`, `db`, `de`, `dwh`, `pbi`, `fabric`, `foundry`, `automation`, `qa`, `arch`, `sdd`, `memory`, `skills`.
General areas, any stack: `code`, `data`, `sql`, `api`, `ai`, `deps`, `test`, `ui`, `docs`.
Areas for Fabric data agent work: `sources`, `prep-model`, `prep-sql`, `config`, `runtime`, `sdk`, `eval`, `query`, `perf`, `security`, `delivery`, `alm`, `ops`, `tooling`.

## The flow

**1. Start.** Run `optima.py start` and read the output before anything else. Then `find --area <area>` for the areas the task touches and apply each entry's `do` rule. State in one line which entries apply.

**2. During work, log at the moment of discovery.** Add an entry when one of these happens:

| Kind | Trigger |
|---|---|
| **gotcha** | The platform, SDK or data behaved differently from the docs, the playbook or expectation |
| **oops** | Advice, code or an artifact from this agent was wrong or failed; record what prevents a repeat |
| **aha** | A technique, shortcut or fix worked and its effect was measured |

If `add` reports a similar entry: `confirm` it when it is the same finding, or repeat with `--new` when it is different. An entry seen twice or verified against a primary source is `confirmed`; a first unverified sighting stays `suspected`. `retire` an entry when the product changes and it stops being true.

**3. Finish.** Update memory sections that changed (agents, sources, benchmark results, decisions, open items), add one `log` line, run `optima.py check`, and list in the final report what was added, confirmed or retired, or state that nothing new was learned.

## Writing an entry

- One finding per entry. Fact first, then the rule: `finding` says what is true, `do` says what to do next time.
- Dry and short: title 90 characters, finding 280, do 200, evidence 200. The tool rejects longer text.
- Evidence is required for `confirmed`: a statement id, run date, measured numbers or a doc page.
- Generalize. Strip customer, table and person names unless `--scope project`.
- No secrets, tokens or personal data in either store. The tool blocks obvious ones.
- Not for Optima: project facts (memory), anything the playbook already states unchanged, opinions without evidence.

## Using what was learned

- A `confirmed` entry outranks the playbook when they disagree and the entry is newer. Flag it in the report as a playbook update candidate.
- A `suspected` entry is a hypothesis: test it before relying on it, then `confirm` or `retire`.
- When memory passes 200 lines, fold old work-log lines into Decisions and Benchmarks.
- A `promoted` entry has been written into a skill reference by the kit's dream run. It no longer shows in `start` or `find` (use `find --all`), because the skill now carries the rule. Only dreamer promotes.

## Which reference to read

| Task | File |
|---|---|
| Any store command | `scripts/optima.py`: run it, do not read it |
| Create the stores for a new project, move the folder, share one Optima file, Fabric data agent templates | `references/store-setup.md` and the templates in `assets/` |
| A full `add` command to copy | `references/entry-example.md` |
