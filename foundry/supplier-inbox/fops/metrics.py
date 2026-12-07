"""`metrics [--run ID | --date YYYY-MM-DD]`: Azure Monitor platform metrics for a run's window, matched to the ledger.

Free and read-only: an Entra token for Azure Resource Manager from the same isolated Azure CLI profile and tenant
fops uses for every call (fops.foundry.make_credential), then GET requests to the resource's metric definitions and
metrics (platform metrics are always on; reading them costs nothing). Never signs in, never writes, never prints a
token, a resource id, a subscription id or an endpoint.

The resource: the env var named by [env] resource_id in fops.toml (default FOUNDRY_RESOURCE_ID, the full ARM id of
the Foundry resource), else found by listing the AI Services accounts of FOUNDRY_SUBSCRIPTION_ID and matching the
custom subdomain of FOUNDRY_RESOURCE_ENDPOINT.

What it matches (1-minute buckets, the run's window widened by a minute before and three after, because Azure's
buckets run about a minute behind the ledger clock): tokens per deployment (the run's own Responses calls plus the
tokens CU reported for its internal calls), model requests per deployment and HTTP status (CU's internal calls and
their 429s, which the ledger can't see), CU operations (analyze, result polls, analyzer writes), pages, and Azure's
model cost estimate against the ledger repriced. Anything else that ran in the window (doctor, the portal, another
run) shows in Azure's figures too.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from fops import ledger, runs
from fops.config import Project
from fops.prices import Prices, UnknownPrice, cu_tokens

ARM = "https://management.azure.com"
ARM_SCOPE = "https://management.azure.com/.default"
METRICS_API = "2023-10-01"
ACCOUNTS_API = "2024-10-01"
DEFAULT_RESOURCE_ENV = "FOUNDRY_RESOURCE_ID"
BEFORE, AFTER = timedelta(minutes=1), timedelta(minutes=3)

# metric name -> the dimensions to split by (only those the resource's definition lists are used)
WANTED: dict[str, list[str]] = {
    "ModelRequests": ["ModelDeploymentName", "StatusCode"],
    "InputTokens": ["ModelDeploymentName"],
    "OutputTokens": ["ModelDeploymentName"],
    "FoundryModelEstimatedCost": ["ModelDeploymentName"],
    "TotalCalls": ["OperationName"],
    "ClientErrors": ["OperationName"],
}


class MetricsError(RuntimeError):
    """A clean, printable reason (no ids, endpoints or service messages)."""


Fetch = Callable[[str, dict[str, str]], dict[str, Any]]


# -- Azure side --------------------------------------------------------------------------------------------------------
def auth_message(exc: BaseException) -> str:
    text = str(exc)
    if "az login" in text or "AADSTS" in text or type(exc).__name__ == "CredentialUnavailableError":
        return ("the Azure CLI sign-in in fops' isolated profile is missing or has expired. The owner signs in again "
                "(README, Auth: $env:AZURE_CONFIG_DIR=\"$HOME\\.azure-foundry\"; az login --tenant <tenant>); fops never does.")
    from fops.doctor import describe

    return f"token request failed: {describe(exc)}"


def arm_fetch(project: Project) -> Fetch:
    """GET against Azure Resource Manager with a token from the isolated CLI profile. Errors become MetricsError."""
    from fops.foundry import make_credential

    try:
        token = make_credential(project).get_token(ARM_SCOPE).token
    except Exception as exc:  # noqa: BLE001 - any auth failure is reported plainly
        raise MetricsError(auth_message(exc)) from None

    def fetch(path: str, params: dict[str, str]) -> dict[str, Any]:
        url = ARM + urllib.parse.quote(path) + "?" + urllib.parse.urlencode(params, safe="$", quote_via=urllib.parse.quote)
        req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            try:
                code = (json.loads(exc.read().decode("utf-8")).get("error") or {}).get("code") or ""
            except Exception:  # noqa: BLE001 - not JSON
                code = ""
            hint = " (the signed-in account needs Monitoring Reader or Reader on the resource)" if exc.code == 403 else ""
            raise MetricsError(f"Azure Monitor answered HTTP {exc.code} {code}".rstrip() + hint) from None
        except urllib.error.URLError as exc:
            raise MetricsError(f"no connection to Azure Resource Manager ({type(exc.reason).__name__})") from None

    return fetch


def resource_id(project: Project, fetch: Fetch) -> tuple[str, str]:
    """(resource id, how it was found). The id is used in requests only, never printed."""
    env_name = project.raw.get("env", {}).get("resource_id", DEFAULT_RESOURCE_ENV)
    if os.environ.get(env_name):
        return os.environ[env_name].strip().rstrip("/"), f"from {env_name}"
    endpoint, sub = project.env("resource_endpoint"), project.env("subscription_id")
    if not endpoint or not sub:
        raise MetricsError(f"set {env_name} (the Foundry resource's ARM id), or FOUNDRY_RESOURCE_ENDPOINT and "
                           "FOUNDRY_SUBSCRIPTION_ID so fops can find it")
    label = (urllib.parse.urlparse(endpoint.strip()).hostname or "").split(".")[0].lower()
    listed = fetch(f"/subscriptions/{sub.strip()}/providers/Microsoft.CognitiveServices/accounts",
                   {"api-version": ACCOUNTS_API}).get("value") or []
    hits = [a for a in listed if label and label in {str((a.get("properties") or {}).get("customSubDomainName", "")).lower(),
                                                     str(a.get("name", "")).lower()}]
    if len(hits) != 1:
        raise MetricsError(f"found {len(hits)} AI Services accounts matching FOUNDRY_RESOURCE_ENDPOINT in "
                           f"FOUNDRY_SUBSCRIPTION_ID; set {env_name} to the resource's ARM id")
    return hits[0]["id"], "found by FOUNDRY_RESOURCE_ENDPOINT in FOUNDRY_SUBSCRIPTION_ID"


def _name(obj: dict[str, Any]) -> str:
    n = obj.get("name")
    return (n.get("value") if isinstance(n, dict) else n) or ""


@dataclass
class Series:
    metric: str
    aggregation: str
    dims: dict[str, str]
    total: float


def definitions(fetch: Fetch, rid: str) -> dict[str, dict[str, Any]]:
    body = fetch(f"{rid}/providers/Microsoft.Insights/metricDefinitions", {"api-version": METRICS_API})
    return {_name(d): d for d in body.get("value") or []}


def wanted_metrics(defs: dict[str, dict[str, Any]]) -> dict[str, list[str]]:
    """WANTED metrics the resource offers, plus every metric about pages, each with the dimensions it supports."""
    names = [n for n in WANTED if n in defs] + sorted(n for n in defs if "page" in n.lower() and n not in WANTED)
    out = {}
    for n in names:
        dims = [(d.get("value") or _name(d)) if isinstance(d, dict) else str(d) for d in defs[n].get("dimensions") or []]
        have = {d.lower(): d for d in dims if d}
        out[n] = [have[d.lower()] for d in WANTED.get(n, []) if d.lower() in have]
    return out


def aggregation(defn: dict[str, Any]) -> str:
    supported = defn.get("supportedAggregationTypes") or []
    return "Total" if "Total" in supported or not supported else defn.get("primaryAggregationType") or supported[0]


def query(fetch: Fetch, rid: str, defs: dict[str, dict[str, Any]], start: datetime, end: datetime) -> list[Series]:
    out: list[Series] = []
    span = f"{start.strftime('%Y-%m-%dT%H:%M:%SZ')}/{end.strftime('%Y-%m-%dT%H:%M:%SZ')}"
    for metric, dims in wanted_metrics(defs).items():
        agg = aggregation(defs[metric])
        params = {"api-version": METRICS_API, "metricnames": metric, "timespan": span, "interval": "PT1M",
                  "aggregation": agg, "top": "100"}
        if dims:
            params["$filter"] = " and ".join(f"{d} eq '*'" for d in dims)
        body = fetch(f"{rid}/providers/Microsoft.Insights/metrics", params)
        for m in body.get("value") or []:
            for ts in m.get("timeseries") or []:
                labels = {_name(md).lower(): str(md.get("value")) for md in ts.get("metadatavalues") or []}
                total = sum(float(p.get(agg.lower()) or 0) for p in ts.get("data") or [])
                out.append(Series(metric=_name(m) or metric, aggregation=agg, dims=labels, total=total))
    return out


def sum_by(series: list[Series], metric: str, *dims: str) -> dict[tuple[str, ...], float]:
    acc: dict[tuple[str, ...], float] = defaultdict(float)
    for s in series:
        if s.metric == metric:
            acc[tuple(s.dims.get(d.lower(), "") for d in dims)] += s.total
    return dict(acc)


# -- ledger side -------------------------------------------------------------------------------------------------------
def deployment_of(project: Project, model: str) -> str:
    """CU reports tokens by model name; the CU defaults in fops.toml map a model name to its deployment."""
    return (project.cu.get("expected_defaults") or {}).get(model, model)


@dataclass
class LedgerSide:
    tokens_in: dict[str, int]
    tokens_out: dict[str, int]
    direct_calls: dict[str, int]  # Responses calls per deployment (fops' own requests)
    cu_tokens_by: dict[str, int]  # deployments CU used internally: number of analyze lines that reported them
    analyze: int
    pages: int
    creates: int
    usd_by: dict[str, float]  # repriced model-token cost per deployment
    errors: int


def ledger_side(project: Project, prices: Prices, rows: list[dict[str, Any]]) -> LedgerSide:
    tin: dict[str, int] = defaultdict(int)
    tout: dict[str, int] = defaultdict(int)
    direct: dict[str, int] = defaultdict(int)
    cu_by: dict[str, int] = defaultdict(int)
    usd: dict[str, float] = defaultdict(float)
    analyze = pages = creates = errors = 0
    for r in rows:
        errors += r.get("status") != "ok"
        analyze += r.get("op") == "cu.analyze"  # every attempt: a failed one is a request on Azure's side too
        creates += r.get("op") == "cu.create_analyzer"
        if r.get("status") != "ok":
            continue
        u = r.get("usage") or {}
        if r.get("op") == "responses.create":
            dep = r["target"]
            direct[dep] += 1
            tin[dep] += int(u.get("input_tokens") or 0)
            tout[dep] += int(u.get("output_tokens") or 0)
            try:
                usd[dep] += prices.response_usd(dep, u)
            except UnknownPrice:
                pass
        elif r.get("op") == "cu.analyze":
            pages += sum(int(u.get(k) or 0) for k in ("documentPagesStandard", "documentPagesBasic", "documentPagesMinimal"))
            try:
                per_model = cu_tokens(u)
            except UnknownPrice:
                per_model = {}
            for model, t in per_model.items():
                dep = deployment_of(project, model)
                cu_by[dep] += 1
                tin[dep] += t.get("input", 0)
                tout[dep] += t.get("output", 0)
                try:
                    usd[dep] += prices.tokens_usd(model, t.get("input", 0), t.get("output", 0), t.get("cached-input", 0))
                except UnknownPrice:
                    pass
    return LedgerSide(dict(tin), dict(tout), dict(direct), dict(cu_by), analyze, pages, creates, dict(usd), errors)


# -- the comparison ----------------------------------------------------------------------------------------------------
def _fmt(v: float | int | None, places: int = 0) -> str:
    if v is None:
        return "-"
    return f"{v:,.{places}f}"


def _verdict(a: float | None, b: float | None, places: int = 0) -> str:
    if a is None or b is None:
        return "Azure only" if a is None and b is not None else "ledger only" if b is None and a is not None else "-"
    if round(a, places) == round(b, places):
        return "exact"
    diff = b - a
    return f"Azure {'+' if diff > 0 else ''}{diff:,.{places}f}"


def compare(project: Project, prices: Prices, rows: list[dict[str, Any]], series: list[Series]) -> list[tuple[str, str, str, str]]:
    led = ledger_side(project, prices, rows)
    out: list[tuple[str, str, str, str]] = []
    a_in = sum_by(series, "InputTokens", "ModelDeploymentName")
    a_out = sum_by(series, "OutputTokens", "ModelDeploymentName")
    deps = sorted(set(led.tokens_in) | {k[0] for k in a_in if k[0]} | {k[0] for k in a_out if k[0]})
    for dep in deps:
        li, ai = led.tokens_in.get(dep), a_in.get((dep,))
        lo, ao = led.tokens_out.get(dep), a_out.get((dep,))
        out.append((f"{dep}: input tokens", _fmt(li), _fmt(ai), _verdict(li, ai)))
        if lo or ao:
            out.append((f"{dep}: output tokens", _fmt(lo), _fmt(ao), _verdict(lo, ao)))
    req = sum_by(series, "ModelRequests", "ModelDeploymentName", "StatusCode")
    for dep in sorted({k[0] for k in req} | set(led.direct_calls)):
        statuses = {k[1]: v for k, v in req.items() if k[0] == dep}
        ok = statuses.get("200", 0.0)
        direct = led.direct_calls.get(dep, 0)
        shown = ", ".join(f"{int(v)} x {s or '?'}" for s, v in sorted(statuses.items())) or "none"
        note = f"fops' own calls {direct}"
        if ok - direct > 0:
            note += f"; {int(ok - direct)} more 200s: CU's internal calls (not in the ledger)"
        if statuses.get("429"):
            note += f"; {int(statuses['429'])} throttled (429), retried inside the service"
        out.append((f"{dep}: model requests by status", _fmt(direct) if direct else "-", shown, note))
    ops = sum_by(series, "TotalCalls", "OperationName")
    if ops:
        def verb(op: str) -> str:  # 'ContentAnalyzers_AnalyzeBinary' -> 'analyzebinary'
            return op.rsplit("_", 1)[-1].lower()

        analyze = sum(v for (op,), v in ops.items() if verb(op).startswith("analyze"))
        out.append(("CU analyze calls", _fmt(led.analyze), _fmt(analyze), _verdict(led.analyze, analyze)))
        polls = sum(v for (op,), v in ops.items() if verb(op) == "getresult")
        if polls:
            out.append(("CU result polls", "not logged", _fmt(polls), "Azure only (fops polls every 2 s)"))
        writes = sum(v for (op,), v in ops.items() if verb(op) == "createorreplace")
        if writes or led.creates:
            out.append(("CU analyzer writes", _fmt(led.creates), _fmt(writes), _verdict(led.creates, writes)))
        for (op,), v in sorted(ops.items()):
            if v and not (verb(op).startswith("analyze") or verb(op) in ("getresult", "createorreplace")):
                out.append((f"calls: {op or '?'}", "-", _fmt(v), "Azure only"))
    for metric in sorted({s.metric for s in series if "page" in s.metric.lower()}):
        v = sum(sum_by(series, metric).values())
        out.append((f"pages ({metric})", _fmt(led.pages), _fmt(v), _verdict(led.pages, v)))
    errs = sum_by(series, "ClientErrors", "OperationName")
    if errs:
        split = ", ".join(f"{int(v)} {k[0] or '?'}" for k, v in sorted(errs.items()) if v)
        out.append(("client errors (4xx; ledger: failed lines)", _fmt(led.errors), _fmt(sum(errs.values())),
                    (split + "; " if split else "") + "429s count here; other 4xx are usually free lookups"))
    cost = sum_by(series, "FoundryModelEstimatedCost", "ModelDeploymentName")
    for (dep,), v in sorted(cost.items()):
        lv = led.usd_by.get(dep)
        out.append((f"{dep}: model cost USD (Azure estimate, preview)", _fmt(lv, 4), _fmt(v, 4), _verdict(lv, v, 4)))
    return out


def window(rows: list[dict[str, Any]]) -> tuple[datetime, datetime]:
    start = min(runs.start_of(r) for r in rows).astimezone(timezone.utc).replace(second=0, microsecond=0) - BEFORE
    end = max(runs.end_of(r) for r in rows).astimezone(timezone.utc).replace(second=0, microsecond=0) + AFTER
    return start, end


def select(rows: list[dict[str, Any]], prices: Prices, run_ref: str | None, day: str | None) -> tuple[str, list[dict[str, Any]]]:
    if day:
        picked = [r for r in rows if runs.start_of(r).date().isoformat() == day]
        if not picked:
            raise runs.RunNotFound(f"no ledger lines on {day}")
        return f"all runs on {day} ({len({r['run_id'] for r in picked})})", picked
    all_runs = runs.group(rows, prices)
    if not all_runs:
        raise runs.RunNotFound("the ledger is empty")
    run = runs.find(all_runs, run_ref) if run_ref else all_runs[-1]
    return f"run {run.run_id} ({run.stage})", run.rows


def run(project: Project, prices: Prices, *, run_ref: str | None = None, day: str | None = None,
        out: Callable[[str], None] = print, fetch: Fetch | None = None) -> int:
    rows = ledger.read(project.ledger_path)
    try:
        label, picked = select(rows, prices, run_ref, day)
    except runs.RunNotFound as exc:
        out(f"metrics: {exc}")
        return 1
    start, end = window(picked)
    out(f"metrics: Azure Monitor platform metrics for {label}, window {start:%Y-%m-%d %H:%M}-{end:%H:%M} UTC "
        "(1-minute buckets; free GET requests, nothing written)")
    try:
        from fops.foundry import use_isolated_profile

        if fetch is None:
            use_isolated_profile(project)
            fetch = arm_fetch(project)
        rid, how = resource_id(project, fetch)
        out(f"  resource: {how} (id not shown)")
        defs = definitions(fetch, rid)
        series = query(fetch, rid, defs, start, end)
    except MetricsError as exc:
        out(f"metrics: {exc}")
        return 1
    missing = [m for m in WANTED if m not in defs]
    table = compare(project, prices, picked, series)
    w = [max(len(r[i]) for r in table + [("figure", "ledger", "Azure Monitor", "")]) for i in range(3)]
    out(f"  {'figure':{w[0]}}  {'ledger':>{w[1]}}  {'Azure Monitor':>{w[2]}}  result")
    for fig, lv, av, verdict in table:
        out(f"  {fig:{w[0]}}  {lv:>{w[1]}}  {av:>{w[2]}}  {verdict}")
    if missing:
        out(f"  note: the resource offers no metric named {', '.join(missing)}")
    out("  Ledger tokens per deployment = fops' own Responses calls + the tokens CU reported for its internal calls "
        "(input includes cached). Other activity in the window (doctor, the portal) counts on Azure's side.")
    return 0
