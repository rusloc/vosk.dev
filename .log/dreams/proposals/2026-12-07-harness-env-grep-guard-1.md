---
target: .claude/settings.json (project hooks) + .claude/hooks/env_guard.py
kind: harness
class: meaning
evidence: P-009, O-0029; daily-2026-11-25 #10 (a secret scan opened .env.example), daily-2026-12-06 #14 (a recursive grep opened a .env.local, name printed only); daily-2026-08-06 (shell prefix denies cannot match interior wildcards)
source: unnamed
risk: low; the guard only refuses a recursive search that lacks an .env exclude, and says how to fix it
status: proposed
---

## Problem
The owner's rule says no tool ever reads a `.env*` file. The deny list covers the file tools and `cat`/`head`/`tail`
of a named `.env` file, but a recursive `grep -r` (or `findstr /s`, `Select-String -Recurse`, `rg --hidden`) opens every
file under its path, `.env.local` included. It happened twice in two weeks with the rule in CLAUDE.md both times.

## Change
1. Add a `PreToolUse` hook for the shell tools in `.claude/settings.json`:

   ```json
   { "hooks": { "PreToolUse": [ { "matcher": "Bash|PowerShell", "hooks": [ { "type": "command",
     "command": "python .claude/hooks/env_guard.py" } ] } ] } }
   ```
2. `.claude/hooks/env_guard.py` (standard library only): read the hook JSON on stdin, take `tool_input.command`.
   Refuse (print the reason to stderr, exit 2) when the command
   - runs `grep`/`egrep` with `-r`, `-R`, `--recursive` or a `-…r…` flag cluster, and has no `--exclude=.env*` /
     `--exclude='.env*'` / `--exclude=".env*"`; or
   - runs `rg` with `--hidden`, `-u`, `-uu`, `--no-ignore`, and has no `--glob '!.env*'` / `-g '!.env*'`; or
   - runs `findstr` with `/s`, or `Select-String` after `-Recurse`, and the text `.env` does not appear in an exclude.
   Reason text: `recursive search without an .env exclude: add --exclude='.env*' (grep) or --glob '!.env*' (rg)`.
   Otherwise exit 0. No network, no file writes.
3. CLAUDE.md, section ".env.local — DO NOT READ", add one line at the end of the first bullet:
   `A hook (.claude/hooks/env_guard.py) refuses a recursive search that has no .env exclude.`

## Why here
Layer 6 (harness). The rule is already in CLAUDE.md (layer 5) and was broken twice; a shell prefix deny cannot match a
recursive grep, and an Optima lesson (O-0029) is read only when an agent looks it up. A hook runs on every call.

## Check
P-009 has no new hit for 30 days. Test once: `grep -rn foo foundry/` is refused; `grep -rn --exclude='.env*' foo foundry/`
runs.
