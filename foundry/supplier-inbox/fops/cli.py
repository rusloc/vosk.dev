"""python -m fops <command>: the control node for the Foundry showcases.

Commands
  doctor                 free, read-only checks: env names, Azure CLI token for the tenant, deployments, CU defaults
  cu-defaults            free GET + plan of the CU default model mapping; with --go <digest> one free PATCH
  plan [stage ...]       offline: every planned paid / write call per stage, pages, model, cost, what is cached
  run <stage>            dry run by default; with --go <digest> makes the plan's uncached calls
  triage | read-docs     shortcuts for `run triage` and `run read-docs`
  checks [--strict]      scores the cached outputs against data/golden.jsonl (offline)
  cache stats            cached / stale items per stage, ledger totals (offline)
  runs [--date D]        one line per run from the ledger: calls, tokens, wall time, cost counted vs repriced (offline)
  run <run_id>           one run call by call: start, duration, gap, tokens, cost (offline; a unique part of the id works)
  viewer [--out PATH]    the HTML run viewer, default <repo>/.log/report/<today>-supplier-inbox-run.html (offline)
  metrics [--run ID]     Azure Monitor platform metrics for a run's window matched to the ledger (free GETs, read-only)
  infra plan|apply       not built yet

Exit codes: 0 ok (a dry run is ok), 1 error or failed check, 2 refused (gate), 3 stopped by the spend cap.
"""

from __future__ import annotations

import argparse
import importlib
import json
import sys
from collections import defaultdict
from pathlib import Path

from fops import config, cu_defaults, doctor, ledger, runs
from fops.cache import Store
from fops.context import Context
from fops.plan import StagePlan, render
from fops.prices import Prices, UnknownPrice


def _common(p: argparse.ArgumentParser) -> None:
    p.add_argument("--only", help="comma-separated item ids (e.g. em-014,em-019 or D05)")
    p.add_argument("--cap", type=float, help="spend cap for this run in USD (default from fops.toml)")
    p.add_argument("--quiet", action="store_true", help="totals only, no per-item lines")


def _go(p: argparse.ArgumentParser) -> None:
    p.add_argument("--go", metavar="DIGEST", help="run the paid calls of the plan printed with this digest")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="fops", description="Control node for the Microsoft Foundry showcases.")
    p.add_argument("--project", type=Path, help="folder with fops.toml (default: current folder or a parent)")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("doctor", help="free, read-only checks")
    cud = sub.add_parser("cu-defaults", help="set the CU default model mapping from fops.toml (plan unless --go)")
    cud.add_argument("--go", metavar="DIGEST", help="send the PATCH of the plan printed with this digest")
    pl = sub.add_parser("plan", help="planned paid calls per stage (offline)")
    pl.add_argument("stages", nargs="*")
    pl.add_argument("--json", action="store_true")
    _common(pl)
    r = sub.add_parser("run", help="run a stage (dry run unless --go), or show a recorded run by its id")
    r.add_argument("stage", help="a stage from fops.toml, or a run id from `fops runs` (a unique part of it works)")
    r.add_argument("--json", action="store_true", help="with a run id: the run and its ledger lines as JSON")
    _common(r)
    _go(r)
    for name in ("triage", "read-docs"):
        a = sub.add_parser(name, help=f"run {name} (dry run unless --go)")
        _common(a)
        _go(a)
    c = sub.add_parser("checks", help="score cached outputs against data/golden.jsonl")
    c.add_argument("--strict", action="store_true", help="exit 1 when a gate fails or the cache is incomplete")
    cs = sub.add_parser("cache", help="cache statistics")
    cs.add_argument("action", choices=["stats"])
    rs = sub.add_parser("runs", help="runs in the ledger (offline)")
    rs.add_argument("run_id", nargs="?", help="show this run call by call (same as `run <run_id>`)")
    rs.add_argument("--date", metavar="YYYY-MM-DD", help="only runs that started on this UTC date")
    rs.add_argument("--json", action="store_true")
    v = sub.add_parser("viewer", help="write the HTML run viewer (offline)")
    v.add_argument("--out", type=Path, help="output file (default <repo>/.log/report/<today>-supplier-inbox-run.html)")
    m = sub.add_parser("metrics", help="Azure Monitor metrics for a run, matched to the ledger (free, read-only)")
    m.add_argument("--run", dest="run_id", metavar="ID", help="run id or a unique part of it (default: the latest run)")
    m.add_argument("--date", metavar="YYYY-MM-DD", help="every run that started on this UTC date instead of one run")
    inf = sub.add_parser("infra", help="infrastructure as code (not built yet)")
    inf.add_argument("action", choices=["plan", "apply"])
    return p


def _context(project: config.Project, args: argparse.Namespace) -> Context:
    only = {s.strip() for s in args.only.split(",") if s.strip()} if getattr(args, "only", None) else None
    return Context(project=project, store=Store(project.cache_dir), prices=Prices.load(), only=only)


def _module(path: str):
    return importlib.import_module(path)


def _plan(project: config.Project, ctx: Context, stage: str) -> tuple[object, StagePlan]:
    mod = _module(project.stage(stage)["module"])
    return mod, mod.plan(ctx)


def cmd_plan(project: config.Project, args: argparse.Namespace) -> int:
    ctx = _context(project, args)
    cap = args.cap or project.spend_cap
    plans = [_plan(project, ctx, s)[1] for s in (args.stages or list(project.stages()))]
    if args.json:
        print(json.dumps([p.as_dict() for p in plans], indent=2))
        return 0
    print(f"plan for {project.name} (offline; prices in fops/prices.toml are unverified estimates)")
    for p in plans:
        print(render(p, cap, verbose=not args.quiet))
    tot = [p.totals() for p in plans]
    print(f"== all stages: {sum(t['paid_calls'] for t in tot)} paid calls, {sum(t['pages'] for t in tot)} pages, "
          f"est {sum(t['est_usd'] for t in tot):.4f} USD, max {sum(t['max_usd'] for t in tot):.4f} USD")
    return 0


def cmd_run(project: config.Project, stage: str, args: argparse.Namespace) -> int:
    from fops.foundry import Foundry  # imported here so offline commands never load the Azure SDKs

    ctx = _context(project, args)
    cap = args.cap or project.spend_cap
    mod, plan = _plan(project, ctx, stage)
    print(render(plan, cap, verbose=not args.quiet))
    if not plan.to_run:
        print("nothing to call: every item is cached (zero paid calls).")
        return 0
    cmd = "triage" if stage == "triage" else "read-docs" if stage == "read-docs" else f"run {stage}"
    if not args.go:
        print(f"dry run: nothing was called. After reading the plan: python -m fops {cmd} --go {plan.digest()}"
              + (f" --only {args.only}" if args.only else ""))
        return 0
    if not plan.final:
        print("refused: the plan is not final (run the stage it depends on first).")
        return 2
    if args.go != plan.digest():
        print(f"refused: --go {args.go} doesn't match this plan's digest {plan.digest()}. Read the plan above first.")
        return 2
    if plan.totals()["max_usd"] > cap:
        print(f"refused: worst case {plan.totals()['max_usd']:.4f} USD is above the cap {cap:.2f}; narrow it with "
              "--only or raise it with --cap.")
        return 2
    led = ledger.Ledger(project.ledger_path, cap)
    ctx.foundry = Foundry(project, ctx.prices, ledger=led, allow_paid=True)
    try:
        for line in mod.run(ctx, plan):
            print(line)
    except ledger.SpendCapReached as exc:
        print(f"stopped: {exc}")
        return 3
    finally:
        print(f"run {led.run_id}: {led.calls} calls, {led.spent_usd:.4f} USD counted, ledger {project.ledger_path.name}")
    return 0


def cmd_checks(project: config.Project, args: argparse.Namespace) -> int:
    mod = _module(project.raw["checks"]["module"])
    lines, gates = mod.run(_context(project, args))
    print("\n".join(lines))
    failed = [g for g, v in gates.items() if v is not True]
    if args.strict and failed:
        print(f"strict: not passed: {', '.join(failed)}")
        return 1
    return 0


def cmd_cache_stats(project: config.Project, args: argparse.Namespace) -> int:
    ctx = _context(project, args)
    print(f"cache folder: {project.cache_dir.name}/")
    for stage, cfg in project.stages().items():
        _, plan = _plan(project, ctx, stage)
        files = set(ctx.store.items(cfg.get("cache", stage)))
        stale = sorted(c.item for c in plan.calls if not c.cached and c.item in files)
        t = plan.totals()
        print(f"  {stage:10} {t['cached']}/{t['items']} current, {len(stale)} stale, {t['calls']} would be called"
              + (f" (stale: {', '.join(stale)})" if stale else ""))
    rows = ledger.read(project.ledger_path)
    by: dict[tuple[str, str], list[float]] = defaultdict(lambda: [0, 0.0])
    for r in rows:
        acc = by[(r.get("stage", "?"), r.get("op", "?"))]
        acc[0] += 1
        acc[1] += r.get("counted_usd") or 0.0
    print(f"  ledger: {len(rows)} calls, {sum(v[1] for v in by.values()):.4f} USD counted, "
          f"{len({r.get('run_id') for r in rows})} runs")
    for (stage, op), (n, usd) in sorted(by.items()):
        print(f"    {stage:10} {op:20} {n:4} calls  {usd:.4f} USD")
    return 0


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    args = build_parser().parse_args(argv)
    try:
        project = config.load(args.project)
        if args.cmd == "doctor":
            return doctor.run(project, Prices.load())
        if args.cmd == "cu-defaults":
            return cu_defaults.run(project, Prices.load(), args.go)
        if args.cmd == "plan":
            return cmd_plan(project, args)
        if args.cmd in ("triage", "read-docs"):
            return cmd_run(project, args.cmd, args)
        if args.cmd == "run":
            if args.stage not in project.stages():
                rows = ledger.read(project.ledger_path)
                if runs.looks_like_run(args.stage, runs.group(rows, Prices.load())):
                    if args.go:
                        print("refused: --go runs a stage; a run id only shows a recorded run.")
                        return 2
                    return runs.run_command(rows, Prices.load(), ref=args.stage, as_json=args.json)
            return cmd_run(project, args.stage, args)
        if args.cmd == "runs":
            return runs.run_command(ledger.read(project.ledger_path), Prices.load(), ref=args.run_id, day=args.date,
                                    as_json=args.json)
        if args.cmd == "viewer":
            from fops import viewer  # reads the pipeline modules; only this command needs them

            return viewer.run(project, args.out)
        if args.cmd == "metrics":
            from fops import metrics

            return metrics.run(project, Prices.load(), run_ref=args.run_id, day=args.date)
        if args.cmd == "checks":
            return cmd_checks(project, args)
        if args.cmd == "cache":
            return cmd_cache_stats(project, args)
        if args.cmd == "infra":
            print(f"infra {args.action}: not built yet (later: Bicep under infra/, what-if then deployment create).")
            return 0
    except (config.ConfigError, UnknownPrice, runs.RunNotFound) as exc:
        print(f"error: {exc}")
        return 1
    return 1
