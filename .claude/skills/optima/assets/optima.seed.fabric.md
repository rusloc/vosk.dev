# Optima

Field knowledge for aid: tricky things learned on real data and real tasks. Dry, one finding per entry, fact plus rule.
Managed with `optima.py`. Do not hand-edit the meta line.

- kinds: gotcha (the platform behaves unexpectedly) | oops (our mistake and how to avoid it) | aha (a technique that worked)
- areas: sources, prep-model, prep-sql, config, runtime, sdk, eval, query, perf, security, delivery, alm, ops, tooling
- status: suspected (seen once, unverified) | confirmed (seen twice or verified) | retired (no longer true)
- limits: title 90, finding 280, do 200, evidence 200 characters

## Entries

### O-0001 | gotcha | sdk | Preview-runtime parameter name differs between docs and SDK
- finding: Runtime docs show update_configuration(enable_preview_features=...). SDK 0.1.36a0 takes enable_preview_runtime and marks the method deprecated in favor of update_settings.
- do: Inspect the installed SDK signature before writing management code; never copy parameter names from docs unverified.
- evidence: fabric-data-agent-sdk 0.1.36a0 source vs Learn data-agent-runtime, 2026-11-13.
- meta: status=confirmed; seen=1; first=2026-11-13; last=2026-11-13; scope=general

### O-0002 | aha | eval | Evaluation steps table already holds the generated queries
- finding: evaluate_data_agent writes <table>_steps with sql_steps, dax_steps and kql_steps per question, so pairing a question with its query needs no Query Insights time-window matching.
- do: Join results to steps on id and parse sql_steps; keep Query Insights for cost metrics and real user traffic.
- evidence: SDK 0.1.36a0 evaluation models (RunSteps); not yet run against a live agent.
- meta: status=suspected; seen=1; first=2026-11-13; last=2026-11-13; scope=general

### O-0003 | gotcha | query | login_name is the asker, not the agent
- finding: Agent queries run as the asking user, so Query Insights login_name identifies people. The session's client program is program_name, shown as Run source in Monitor.
- do: Isolate agent traffic by the program_name found in a controlled test or by a dedicated test identity, never by login_name alone.
- evidence: Learn: concept-data-agent, exec_requests_history columns, warehouse monitor page, 2026-11-13.
- meta: status=confirmed; seen=1; first=2026-11-13; last=2026-11-13; scope=general

### O-0004 | gotcha | delivery | Service principal support is documented inconsistently
- finding: One Learn page says service principals work only for ALM; another documents querying a published agent with one (preview, not for KQL sources). Foundry pages disagree too.
- do: Test the exact service-principal scenario in the tenant before designing automation around it.
- evidence: Learn: data-agent-source-control vs data-agent-service-principal, 2026-11-13.
- meta: status=confirmed; seen=1; first=2026-11-13; last=2026-11-13; scope=general

### O-0005 | gotcha | prep-model | Q&A retirement date conflicts across docs
- finding: Prep data for AI needs Q&A enabled on the model. Docs give both December 2026 and February 2027 for Q&A retirement and promise a replacement setting.
- do: Re-check the Q&A dependency before any Prep data for AI work from December 2026 on.
- evidence: Learn: semantic-model-best-practices vs copilot-prepare-data-ai-verified-answers, 2026-11-13.
- meta: status=confirmed; seen=1; first=2026-11-13; last=2026-11-13; scope=general

### O-0006 | oops | tooling | Case-sensitive allow-list check would flag valid queries
- finding: Comparing parsed table and column names to rule lists case-sensitively rejects correct SQL, because T-SQL identifiers are normally case-insensitive.
- do: Lower-case both sides when checking generated SQL against table or column rules.
- evidence: Caught in review of da_checks.violations before release, 2026-11-13.
- meta: status=confirmed; seen=1; first=2026-11-13; last=2026-11-13; scope=general
