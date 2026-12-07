"""`runs` and `run <run_id>`: the ledger read back as runs and as a per-call timeline (offline, free).

Every figure comes from cache/ledger.jsonl. Lines stay as written; the "repriced" column prices each line's recorded
usage with today's prices.toml (Prices.ledger_usd), so a pricing fix shows on old runs without rewriting them.
A call's start is its finish time (`ts`, whole seconds) minus its duration (`ms`).
"""

from __future__ import annotations

import json
import re
import statistics
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from typing import Any, Callable

from fops.prices import Prices, UnknownPrice, cu_pages, cu_tokens

RUN_ID = re.compile(r"^\d{8}T\d{6}Z-[0-9a-f]{4}$")


class RunNotFound(LookupError):
    pass


def start_of(row: dict[str, Any]) -> datetime:
    return datetime.fromisoformat(row["ts"]) - timedelta(milliseconds=row.get("ms") or 0)


def end_of(row: dict[str, Any]) -> datetime:
    return datetime.fromisoformat(row["ts"])


def is_embedding(model: str) -> bool:
    return model.startswith("text-embedding-")


def tokens(row: dict[str, Any]) -> dict[str, int]:
    """Tokens of one ledger line: input (cached included), cached, output, embedding (CU's internal embedding calls)."""
    u = row.get("usage") or {}
    if row.get("op") == "responses.create":
        return {"input": int(u.get("input_tokens") or 0),
                "cached": int((u.get("input_tokens_details") or {}).get("cached_tokens") or 0),
                "output": int(u.get("output_tokens") or 0), "embedding": 0}
    out = {"input": 0, "cached": 0, "output": 0, "embedding": 0}
    try:
        per_model = cu_tokens(u)
    except UnknownPrice:
        return out
    for model, t in per_model.items():
        if is_embedding(model):
            out["embedding"] += t.get("input", 0)
        else:
            out["input"] += t.get("input", 0)
            out["cached"] += t.get("cached-input", 0)
            out["output"] += t.get("output", 0)
    return out


def models_of(row: dict[str, Any]) -> list[str]:
    """The model deployments a line used: the target of a Responses call, the token keys of a CU call."""
    if row.get("op") == "responses.create":
        return [row["target"]]
    try:
        return sorted(cu_tokens(row.get("usage") or {}))
    except UnknownPrice:
        return []


@dataclass
class Run:
    run_id: str
    start: datetime
    end: datetime
    stages: list[str]
    targets: list[str]
    calls: int
    ok: int
    errors: int
    throttled: int
    pages: int
    tokens: dict[str, int]
    cost_usd: float  # recorded cost_usd where it is set
    blank: int  # lines with no recorded cost_usd
    counted_usd: float  # what the spend cap counted
    repriced_usd: float  # recorded usage at today's prices
    unpriced: int  # lines today's prices still can't price
    slowest: tuple[str, float] | None
    rows: list[dict[str, Any]] = field(default_factory=list, repr=False)

    @property
    def wall_s(self) -> float:
        return (self.end - self.start).total_seconds()

    @property
    def stage(self) -> str:
        main = [s for s in self.stages if s != "analyzers"]
        return ", ".join(main or self.stages)

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d.pop("rows")
        d.update(start=self.start.isoformat(), end=self.end.isoformat(), wall_s=round(self.wall_s, 1), stage=self.stage)
        return d


def _unique(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


def summarize(run_id: str, rows: list[dict[str, Any]], prices: Prices) -> Run:
    rows = sorted(rows, key=start_of)
    tok = {"input": 0, "cached": 0, "output": 0, "embedding": 0}
    repriced, unpriced = 0.0, 0
    for r in rows:
        for k, v in tokens(r).items():
            tok[k] += v
        usd = prices.ledger_usd(r)
        if usd is None:
            unpriced += 1
        else:
            repriced += usd
    slow = max(rows, key=lambda r: r.get("ms") or 0)
    return Run(
        run_id=run_id,
        start=start_of(rows[0]),
        end=max(end_of(r) for r in rows),
        stages=_unique([r.get("stage", "?") for r in rows]),
        targets=_unique([r.get("target", "?") for r in rows]),
        calls=len(rows),
        ok=sum(r.get("status") == "ok" for r in rows),
        errors=sum(r.get("status") == "error" for r in rows),
        throttled=sum(r.get("status") == "throttled" for r in rows),
        pages=sum(cu_pages(r.get("usage") or {}) for r in rows if r.get("op") == "cu.analyze"),
        tokens=tok,
        cost_usd=sum(r.get("cost_usd") or 0.0 for r in rows),
        blank=sum(r.get("cost_usd") is None for r in rows),
        counted_usd=sum(r.get("counted_usd") or 0.0 for r in rows),
        repriced_usd=repriced,
        unpriced=unpriced,
        slowest=(slow.get("item", "?"), (slow.get("ms") or 0) / 1000) if slow.get("ms") else None,
        rows=rows,
    )


def group(rows: list[dict[str, Any]], prices: Prices) -> list[Run]:
    by: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        by.setdefault(r.get("run_id", "?"), []).append(r)
    return sorted((summarize(k, v, prices) for k, v in by.items()), key=lambda run: run.start)


def find(runs: list[Run], ref: str) -> Run:
    """A run by its id, or by a unique part of it (e.g. '5620' or '202138Z-5620')."""
    exact = [r for r in runs if r.run_id == ref]
    if exact:
        return exact[0]
    hits = [r for r in runs if ref and (r.run_id.endswith(ref) or r.run_id.startswith(ref))]
    if len(hits) == 1:
        return hits[0]
    if hits:
        raise RunNotFound(f"{ref!r} matches {len(hits)} runs: {', '.join(r.run_id for r in hits)}")
    raise RunNotFound(f"no run {ref!r} in the ledger (fops runs lists them)")


def looks_like_run(ref: str, runs: list[Run]) -> bool:
    return bool(RUN_ID.match(ref)) or any(ref and (r.run_id.endswith(ref) or r.run_id.startswith(ref)) for r in runs)


def _n(v: int) -> str:
    return f"{v:,}"


def _wall(s: float) -> str:
    return f"{s:.1f} s" if s < 60 else f"{int(s // 60)} min {s % 60:02.0f} s"


def _usd(v: float | None, places: int = 4) -> str:
    return "-" if v is None else f"{v:.{places}f}"


def render_runs(runs: list[Run]) -> list[str]:
    head = (f"{'run':22} {'start UTC':19} {'stage':11} {'calls':>5} {'ok/err/thr':>10} {'wall':>10} "
            f"{'tokens in (cached) / out (+emb)':>32} {'pages':>5} {'counted':>8} {'repriced':>8}  slowest call; targets")
    lines = [head, "-" * len(head)]
    for r in runs:
        t = r.tokens
        tok = f"{_n(t['input'])} ({_n(t['cached'])}) / {_n(t['output'])}" + (f" +{_n(t['embedding'])}" if t["embedding"] else "")
        rep = _usd(r.repriced_usd) + ("*" if r.unpriced else "")
        slow = f"{r.slowest[0]} {r.slowest[1]:.1f} s" if r.slowest else "-"
        lines.append(
            f"{r.run_id:22} {r.start.strftime('%Y-%m-%d %H:%M:%S'):19} {r.stage[:11]:11} {r.calls:>5} "
            f"{f'{r.ok}/{r.errors}/{r.throttled}':>10} {_wall(r.wall_s):>10} {tok:>32} {r.pages or '':>5} "
            f"{r.counted_usd:>8.4f} {rep:>8}  {slow}; {', '.join(r.targets)}"
        )
    if runs:
        tot = {k: sum(r.tokens[k] for r in runs) for k in runs[0].tokens}
        lines.append("-" * len(head))
        lines.append(
            f"{len(runs)} runs, {sum(r.calls for r in runs)} calls ({sum(r.ok for r in runs)} ok, "
            f"{sum(r.errors for r in runs)} error, {sum(r.throttled for r in runs)} throttled), "
            f"tokens {_n(tot['input'])} in ({_n(tot['cached'])} cached) / {_n(tot['output'])} out"
            + (f" + {_n(tot['embedding'])} embedding" if tot["embedding"] else "")
            + f", counted {sum(r.counted_usd for r in runs):.4f} USD, repriced {sum(r.repriced_usd for r in runs):.4f} USD"
        )
    lines.append("counted = what the spend cap used when the run happened (a blank cost counts at its worst case); "
                 "repriced = the recorded usage at today's fops/prices.toml (unverified rates). * = a line still unpriced.")
    return lines


def _pct(values: list[float], q: float) -> float:
    if len(values) == 1:
        return values[0]
    return statistics.quantiles(values, n=100, method="inclusive")[int(q) - 1]


def render_run(run: Run, prices: Prices) -> list[str]:
    calls_s = sum((r.get("ms") or 0) for r in run.rows) / 1000
    lines = [
        f"run {run.run_id}: {run.stage}, {run.start.strftime('%Y-%m-%d %H:%M:%S')} - {run.end.strftime('%H:%M:%S')} UTC, "
        f"wall {_wall(run.wall_s)}, calls {calls_s:.1f} s, {run.calls} calls ({run.ok} ok, {run.errors} error, "
        f"{run.throttled} throttled)",
    ]
    longest = max((r.get("ms") or 0) for r in run.rows) or 1
    head = (f"  {'start':8} {'+s':>6} {'s':>6} {'gap s':>6}  {'op':18} {'item':16} {'target':17} {'status':9} "
            f"{'pp':>2} {'in':>7} {'cached':>7} {'out':>6} {'emb':>5} {'cost':>8} {'counted':>8} {'repriced':>8}  time")
    lines += [head, "  " + "-" * (len(head) - 2)]
    prev_end = None
    for r in run.rows:
        s0, s1 = start_of(r), end_of(r)
        gap = "-" if prev_end is None else f"{(s0 - prev_end).total_seconds():.1f}"
        prev_end = s1 if prev_end is None else max(prev_end, s1)
        t = tokens(r)
        pages = cu_pages(r.get("usage") or {}) if r.get("op") == "cu.analyze" else 0
        bar = "#" * max(1, round(20 * (r.get("ms") or 0) / longest)) if r.get("ms") else ""
        status = r.get("status", "?") + (f" {r['error']}" if r.get("error") else "")
        lines.append(
            f"  {s0.strftime('%H:%M:%S'):8} {(s0 - run.start).total_seconds():>6.1f} {(r.get('ms') or 0) / 1000:>6.1f} "
            f"{gap:>6}  {r.get('op', '?'):18} {r.get('item', '?')[:16]:16} {r.get('target', '?')[:17]:17} {status[:9]:9} "
            f"{pages or '':>2} {_n(t['input']):>7} {_n(t['cached']):>7} {_n(t['output']):>6} {_n(t['embedding']) if t['embedding'] else '':>5} "
            f"{_usd(r.get('cost_usd')):>8} {_usd(r.get('counted_usd')):>8} {_usd(prices.ledger_usd(r)):>8}  {bar}"
        )
        if r.get("error") and len(status) > 9:
            lines.append(f"  {'':8} {'':>6} {'':>6} {'':>6}  error: {r['error']}")
    t = run.tokens
    lines.append("  " + "-" * (len(head) - 2))
    lines.append(
        f"  total: {run.pages} pages, tokens {_n(t['input'])} in ({_n(t['cached'])} cached) / {_n(t['output'])} out"
        + (f" + {_n(t['embedding'])} embedding" if t["embedding"] else "")
        + f"; cost recorded {run.cost_usd:.4f}" + (f" ({run.blank} blank)" if run.blank else "")
        + f", counted {run.counted_usd:.4f}, repriced {run.repriced_usd:.4f} USD"
        + (f" ({run.unpriced} still unpriced)" if run.unpriced else "")
    )
    by: dict[tuple[str, str], list[float]] = {}
    for r in run.rows:
        if r.get("ms"):
            by.setdefault((r.get("op", "?"), r.get("target", "?")), []).append(r["ms"] / 1000)
    lines.append(f"  {'per target':38} {'calls':>5} {'total s':>8} {'p50 s':>6} {'p95 s':>6} {'max s':>6}")
    for (op, target), secs in sorted(by.items(), key=lambda kv: -sum(kv[1])):
        lines.append(f"  {op + ' ' + target:38} {len(secs):>5} {sum(secs):>8.1f} {statistics.median(secs):>6.2f} "
                     f"{_pct(secs, 95):>6.2f} {max(secs):>6.2f}")
    lines.append("  gap = this call's start minus the previous call's finish (ts has whole seconds, so +-1 s). "
                 "Waits inside a call (CU's own 429 retries, polling) are not visible here: fops metrics shows them.")
    return lines


def run_command(rows: list[dict[str, Any]], prices: Prices, *, ref: str | None = None, day: str | None = None,
                as_json: bool = False, out: Callable[[str], None] = print) -> int:
    runs = group(rows, prices)
    if ref:
        run = find(runs, ref)
        if as_json:
            out(json.dumps({**run.as_dict(), "rows": run.rows}, indent=2, default=str))
        else:
            for line in render_run(run, prices):
                out(line)
        return 0
    if day:
        runs = [r for r in runs if r.start.date().isoformat() == day]
    if as_json:
        out(json.dumps([r.as_dict() for r in runs], indent=2, default=str))
        return 0
    if not runs:
        out("no runs in the ledger" + (f" on {day}" if day else ""))
        return 0
    for line in render_runs(runs):
        out(line)
    return 0
