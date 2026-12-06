---
target: .claude/settings.json (project hooks) + CLAUDE.md "Logging" line
kind: harness
class: meaning
evidence: P-001; coms stamps estimated or missing on 6 of 7 work days 2026-11-27..12-03 (dailies: "five 01:xx entries had no stamp", "6 stamps were estimated or missing", "10 stamps were estimates", "16 entries without a stamp")
source: unnamed
risk: low; the hook only appends one line to a git-ignored scratch file
status: proposed
---

## Problem
The coms line for each request must carry the request's own time. The rule exists (the main session's EOD memory,
since 09-27), but it is read only at day close, while coms lines are written during the day, often in batches. The
stamps keep drifting; writing the rule again louder will not help (pattern came back after rule).

## Change
1. Add a `UserPromptSubmit` hook in the project settings that appends the prompt's local time and its first 80
   characters to `.log/coms/.stamps-<yyyy-mm-dd>.tsv` (one line: `HH:MM<TAB>text`). Example command (Git Bash):

   ```json
   { "hooks": { "UserPromptSubmit": [ { "hooks": [ { "type": "command",
     "command": "python .claude/hooks/coms_stamp.py" } ] } ] } }
   ```
   `coms_stamp.py` reads the hook JSON on stdin, takes `prompt`, writes `datetime.now().strftime('%H:%M')` and
   `prompt[:80]` with tabs and newlines replaced by spaces, and exits 0. No network, no other file.
2. Add `.log/coms/.stamps-*` to `.gitignore`.
3. Replace in CLAUDE.md "Logging" the first bullet's opening with:
   `.log/coms/coms {yyyy-mm-dd}.md` — append a one-line entry per user request, stamped with that request's time from
   `.log/coms/.stamps-{date}.tsv` (written by a hook at submit time); never estimate a stamp.

## Why here
Layer 6 (harness). A memory rule (layer 1) already failed for more than two months; a stamp taken by the harness at
submit time cannot drift, whoever writes the coms line and whenever.

## Check
P-001 has no new hit for 30 days: the next dailies' consistency checks report 0 estimated or missing stamps.
