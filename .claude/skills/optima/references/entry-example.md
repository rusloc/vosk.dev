# Example of an Optima entry

Example:

```
optima.py add --kind aha --area perf \
  --title "Narrow view cut NL2SQL column sprawl" \
  --finding "On a 100-column fact table the agent projected 40-60 columns per query. Pointing it at a 14-column view gave explicit short select lists." \
  --do "For wide tables, expose a narrow business view and deselect the base table before writing any instruction." \
  --evidence "20-question benchmark, median 31s to 12s, 2026-11-20"
```
