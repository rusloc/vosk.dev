"""Telemetry and pricing fixes (12-04): repricing the 12-03 ledger, token profiles, `runs` / `run <id>`, `metrics`
against fake Azure Monitor answers, and the viewer. Offline: nothing here reaches the network."""

from __future__ import annotations

import copy
import json
import re

import pytest

from fops import cli, config, ledger, metrics, runs
from fops.prices import Prices
from fops.tests import fakes

READ_DOCS = "20261203T202138Z-5620"  # the 12-03 read-docs run in the committed, append-only ledger


@pytest.fixture(scope="module")
def ledger_rows():
    rows = ledger.read(fakes.ROOT / "cache" / "ledger.jsonl")
    if not any(r["run_id"] == READ_DOCS for r in rows):
        pytest.skip("the 12-03 ledger lines are not present")
    return rows


def _run(rows, run_id):
    return [r for r in rows if r["run_id"] == run_id]


# -- pricing --------------------------------------------------------------------------------------------------------
def test_cached_tokens_are_part_of_input_not_extra():
    p = Prices.load()
    usage = {"tokens": {"gpt-5.4-mini-input": 4401, "gpt-5.4-mini-cached-input": 3328, "gpt-5.4-mini-output": 371}}
    expect = ((4401 - 3328) * 0.825 + 3328 * 0.0825 + 371 * 4.95) / 1e6
    assert p.cu_usd(usage) == pytest.approx(expect)
    no_cache = {"tokens": {"gpt-5.4-mini-input": 4401, "gpt-5.4-mini-output": 371}}
    assert p.cu_usd(usage) < p.cu_usd(no_cache)  # caching makes it cheaper, never dearer


def test_deployment_rates_are_the_inferred_multipliers_and_say_so():
    p = Prices.load()
    for model, factor in (("gpt-4.1", 1.21), ("gpt-5.4-mini", 1.1)):
        m = p.model(model)
        for kind in ("input", "cached_input", "output"):
            assert m[f"{kind}_per_1m"] == pytest.approx(m[f"list_{kind}_per_1m"] * factor)
        assert "inferred from Azure's cost metric 12-03, not a price page" in m["basis"]
        assert m["verified"] is False


def test_12_03_read_docs_reprices_to_azures_figures(ledger_rows):
    """The telemetry report's per-document 'Azure-rate $' column and its total (section 2)."""
    p = Prices.load()
    rows = _run(ledger_rows, READ_DOCS)
    by_item = {r["item"]: p.ledger_usd(r) for r in rows if r["op"] == "cu.analyze"}
    expect = {"D01": 0.0116, "D02": 0.0090, "D03": 0.0091, "D04": 0.0095, "D06": 0.0334, "D07": 0.0280, "D10": 0.0271,
              "D13": 0.0200, "D05": 0.0209, "D15": 0.0169, "D08": 0.0280, "D11": 0.0260, "D09": 0.0213, "D14": 0.0050,
              "D16": 0.0208, "D12": 0.0215, "D17": 0.0230}
    assert {k: round(v, 4) for k, v in by_item.items()} == expect
    assert sum(by_item.values()) == pytest.approx(0.3310, abs=0.0005)
    run = runs.summarize(READ_DOCS, rows, p)
    assert run.repriced_usd == pytest.approx(0.3310, abs=0.0005)
    assert run.counted_usd == pytest.approx(0.3836, abs=0.0001) and run.blank == 10 and run.unpriced == 0
    triage = sum(p.ledger_usd(r) for r in ledger_rows if r["op"] == "responses.create" and r["ts"] < "2026-12-04")
    assert triage == pytest.approx(0.0582, abs=0.0002)  # section 2.4, gpt-5.4-mini at Data Zone rates


def test_invoice_estimate_matches_the_observed_mean_and_worst_case_is_a_bound(ledger_rows):
    p = Prices.load()
    invoices = [p.ledger_usd(r) for r in _run(ledger_rows, READ_DOCS) if r["target"] == "prebuilt-invoice"]
    assert p.cu_estimate(1, "gpt-4.1") == pytest.approx(sum(invoices) / len(invoices), rel=0.05)
    assert p.cu_estimate(1, "gpt-4.1", worst=True) >= 1.5 * max(invoices)  # D06 0.0334 broke the old 0.0297
    quotes = [p.ledger_usd(r) for r in _run(ledger_rows, READ_DOCS) if r["target"] == "kestrel_quote" and r["op"] == "cu.analyze"]
    assert p.cu_estimate(1, "gpt-5.4-mini") == pytest.approx(sum(quotes) / len(quotes), rel=0.10)


def test_every_recorded_analyze_call_stays_under_its_worst_case(ledger_rows):
    """If a later run breaks this, the token profile in prices.toml needs the new maximum."""
    p = Prices.load()
    project = config.load(fakes.ROOT, load_env=False)
    for r in ledger_rows:
        if r["op"] != "cu.analyze" or r["status"] != "ok":
            continue
        models = [m for m in runs.models_of(r) if not runs.is_embedding(m)]
        model = metrics.deployment_of(project, models[0]) if models else None
        pages = sum(int(r["usage"].get(k) or 0) for k in ("documentPagesStandard", "documentPagesBasic",
                                                          "documentPagesMinimal"))
        assert p.ledger_usd(r) <= p.cu_estimate(pages, model, worst=True), r["item"]


def test_without_a_token_profile_the_learn_figures_and_doubling_apply():
    raw = copy.deepcopy(Prices.load().raw)
    raw["content_understanding"].pop("token_profiles")
    p = Prices(raw)
    base = 5 / 1000 + 1000 / 1e6
    assert p.cu_estimate(1, "gpt-4.1") == pytest.approx(base + (5200 * 2.42 + 180 * 9.68) / 1e6)
    assert p.cu_estimate(1, "gpt-4.1", worst=True) == pytest.approx(base + (10400 * 2.42 + 360 * 9.68) / 1e6)


def test_ledger_usd_keeps_lines_without_usage_as_recorded():
    p = Prices.load()
    assert p.ledger_usd({"op": "cu.analyze", "status": "throttled", "cost_usd": 0.0, "counted_usd": 0.0}) == 0.0
    assert p.ledger_usd({"op": "cu.analyze", "status": "error", "cost_usd": None, "counted_usd": 0.03}) == 0.03
    assert p.ledger_usd({"op": "cu.create_analyzer", "status": "ok", "usage": {}, "cost_usd": 0.0}) == 0.0
    assert p.ledger_usd({"op": "responses.create", "status": "ok", "target": "gpt-9", "usage": {}}) is None


def test_unpriced_finished_call_counts_at_the_caps_room_and_stops_the_run(tmp_path):
    ctx = fakes.context(tmp_path)
    oa = fakes.FakeOpenAI(lambda r: fakes.response({}))
    f = fakes.foundry(ctx, openai=oa, cap=0.5)
    f.respond(stage="t", item="1", key="k", max_usd=0.01, request={"model": "gpt-9"})  # no price row: unknown cost
    line = ledger.read(ctx.project.ledger_path)[0]
    assert line["cost_usd"] is None and line["counted_usd"] == pytest.approx(0.5)
    with pytest.raises(ledger.SpendCapReached):
        f.respond(stage="t", item="2", key="k", max_usd=0.001, request={"model": "gpt-5.4-nano"})
    assert len(oa.requests) == 1


# -- runs ---------------------------------------------------------------------------------------------------------------
def _row(run_id, ts, ms, status="ok", op="responses.create", item="em-001", **extra):
    base = {"run_id": run_id, "ts": ts, "ms": ms, "status": status, "op": op, "item": item, "stage": "triage",
            "target": "gpt-5.4-mini", "key": "k", "cost_usd": 0.001, "counted_usd": 0.001,
            "usage": {"input_tokens": 1000, "input_tokens_details": {"cached_tokens": 200}, "output_tokens": 100}}
    return {**base, **extra}


RUN_A = "20261204T100000Z-aaaa"
RUN_B = "20261204T110000Z-bbbb"
SYNTH = [
    _row(RUN_A, "2026-12-04T10:00:05+00:00", 3000),
    _row(RUN_A, "2026-12-04T10:00:09+00:00", 2000, item="em-002"),
    _row(RUN_A, "2026-12-04T10:00:30+00:00", 20000, status="throttled", item="em-003", error="HttpResponseError 429",
         usage=None, cost_usd=0.0, counted_usd=0.0),
    _row(RUN_B, "2026-12-04T11:00:10+00:00", 9000, op="cu.analyze", item="D05", stage="read-docs",
         target="prebuilt-invoice", cost_usd=None, counted_usd=0.05,
         usage={"documentPagesStandard": 1, "contextualizationTokens": 1000,
                "tokens": {"gpt-4.1-input": 9000, "gpt-4.1-cached-input": 6000, "gpt-4.1-output": 700,
                           "text-embedding-3-large": 600}}),
]


def test_runs_group_wall_time_tokens_and_statuses():
    out = runs.group(SYNTH, Prices.load())
    assert [r.run_id for r in out] == [RUN_A, RUN_B]
    a, b = out
    assert a.wall_s == pytest.approx(28.0) and (a.calls, a.ok, a.errors, a.throttled) == (3, 2, 0, 1)
    assert a.tokens == {"input": 2000, "cached": 400, "output": 200, "embedding": 0}
    assert a.slowest == ("em-003", 20.0)
    assert b.tokens == {"input": 9000, "cached": 6000, "output": 700, "embedding": 600} and b.pages == 1
    assert b.blank == 1 and b.counted_usd == pytest.approx(0.05) and b.repriced_usd == pytest.approx(
        0.005 + 0.001 + (3000 * 2.42 + 6000 * 0.605 + 700 * 9.68 + 600 * 0.157) / 1e6, abs=1e-6)


def test_find_run_by_id_or_unique_part():
    out = runs.group(SYNTH, Prices.load())
    assert runs.find(out, RUN_A).run_id == RUN_A and runs.find(out, "bbbb").run_id == RUN_B
    with pytest.raises(runs.RunNotFound, match="matches 2 runs"):
        runs.find(out, "20261204T1")
    with pytest.raises(runs.RunNotFound):
        runs.find(out, "zzzz")
    assert runs.looks_like_run("20261203T000000Z-0000", out) and not runs.looks_like_run("triage", out)


def test_run_timeline_shows_gaps_throttles_and_per_target_latency():
    lines = runs.render_run(runs.find(runs.group(SYNTH, Prices.load()), "aaaa"), Prices.load())
    text = "\n".join(lines)
    assert "throttled" in text and "HttpResponseError 429" in text
    plus_s, secs, gap = next(line for line in lines if " em-002 " in line).split()[1:4]
    assert (plus_s, secs, gap) == ("5.0", "2.0", "2.0")  # started 10:00:07, 5 s into the run; previous call ended 10:00:05
    assert "per target" in text and "responses.create gpt-5.4-mini" in text


def _cli(args, tmp_path, monkeypatch, capsys, rows=SYNTH):
    project = fakes.project(tmp_path)
    project.ledger_path.parent.mkdir(parents=True, exist_ok=True)
    project.ledger_path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    monkeypatch.setattr(cli.config, "load", lambda root=None: project)
    code = cli.main(args)
    return code, capsys.readouterr().out


def test_cli_runs_and_run_by_id(tmp_path, monkeypatch, capsys):
    code, out = _cli(["runs"], tmp_path, monkeypatch, capsys)
    assert code == 0 and RUN_A in out and RUN_B in out and "2 runs, 4 calls" in out
    code, out = _cli(["runs", "--date", "2026-12-05"], tmp_path, monkeypatch, capsys)
    assert code == 0 and "no runs" in out
    code, out = _cli(["run", "bbbb"], tmp_path, monkeypatch, capsys)
    assert code == 0 and f"run {RUN_B}" in out and "D05" in out
    code, out = _cli(["run", "bbbb", "--go", "abc"], tmp_path, monkeypatch, capsys)
    assert code == 2 and "refused" in out
    code, out = _cli(["run", "20261203T000000Z-0000"], tmp_path, monkeypatch, capsys)
    assert code == 1 and "no run" in out
    code, out = _cli(["runs", "--json"], tmp_path, monkeypatch, capsys)
    assert [r["run_id"] for r in json.loads(out)] == [RUN_A, RUN_B]


def test_cli_run_with_a_stage_name_still_runs_the_stage(tmp_path, monkeypatch, capsys):
    code, out = _cli(["run", "triage", "--only", "em-019"], tmp_path, monkeypatch, capsys)
    assert code == 0 and "dry run" in out


# -- metrics ------------------------------------------------------------------------------------------------------------
RID = "/subscriptions/s/resourceGroups/g/providers/Microsoft.CognitiveServices/accounts/acct"


def _defn(name, dims):
    return {"name": {"value": name}, "supportedAggregationTypes": ["Total", "Average"], "primaryAggregationType": "Total",
            "dimensions": [{"value": d} for d in dims]}


def _ts(labels, *totals):
    return {"metadatavalues": [{"name": {"value": k.lower()}, "value": v} for k, v in labels.items()],
            "data": [{"timeStamp": "2026-12-04T11:00:00Z", "total": t} for t in totals]}


class FakeArm:
    """Answers like Azure Resource Manager for the read-docs run in SYNTH (RUN_B)."""

    def __init__(self):
        self.calls = []

    def __call__(self, path, params):
        self.calls.append((path, dict(params)))
        if path.endswith("/metricDefinitions"):
            return {"value": [_defn("ModelRequests", ["ModelDeploymentName", "StatusCode", "ApiName"]),
                              _defn("InputTokens", ["ModelDeploymentName"]), _defn("OutputTokens", ["ModelDeploymentName"]),
                              _defn("TotalCalls", ["OperationName"]), _defn("ProcessedDocumentPages", []),
                              _defn("FoundryModelEstimatedCost", ["ModelDeploymentName"]),
                              _defn("ClientErrors", ["OperationName"])]}
        if path.endswith("/providers/Microsoft.CognitiveServices/accounts"):
            return {"value": [{"id": RID, "name": "acct", "properties": {"customSubDomainName": "acct"}},
                              {"id": RID + "2", "name": "other", "properties": {"customSubDomainName": "other"}}]}
        name = params["metricnames"]
        series = {
            "ModelRequests": [_ts({"ModelDeploymentName": "gpt-4.1", "StatusCode": "200"}, 1, 1),
                              _ts({"ModelDeploymentName": "gpt-4.1", "StatusCode": "429"}, 2),
                              _ts({"ModelDeploymentName": "text-embedding-3-large", "StatusCode": "200"}, 1)],
            "InputTokens": [_ts({"ModelDeploymentName": "gpt-4.1"}, 4000, 5000),
                            _ts({"ModelDeploymentName": "text-embedding-3-large"}, 600)],
            "OutputTokens": [_ts({"ModelDeploymentName": "gpt-4.1"}, 700)],
            "TotalCalls": [_ts({"OperationName": "ContentAnalyzers_AnalyzeBinary"}, 1),
                           _ts({"OperationName": "ContentAnalyzers_GetResult"}, 3, 2)],
            "ProcessedDocumentPages": [_ts({}, 1)],
            "FoundryModelEstimatedCost": [_ts({"ModelDeploymentName": "gpt-4.1"}, 0.0177)],
            "ClientErrors": [_ts({"OperationName": "chatcompletions_create"}, 2),
                             _ts({"OperationName": "Evals_Availability"}, 0)],
        }[name]
        return {"value": [{"name": {"value": name}, "timeseries": series}]}


def test_metrics_match_the_ledger_and_show_what_only_azure_sees(tmp_path, monkeypatch):
    for name in ("FOUNDRY_RESOURCE_ID",):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("FOUNDRY_RESOURCE_ENDPOINT", "https://acct.services.ai.azure.com/")
    monkeypatch.setenv("FOUNDRY_SUBSCRIPTION_ID", "s")
    project = fakes.project(tmp_path)
    project.ledger_path.parent.mkdir(parents=True)
    project.ledger_path.write_text("".join(json.dumps(r) + "\n" for r in SYNTH), encoding="utf-8")
    arm, lines = FakeArm(), []
    code = metrics.run(project, Prices.load(), run_ref="bbbb", out=lines.append, fetch=arm)
    text = "\n".join(lines)
    assert code == 0, text
    assert "window 2026-12-04 10:59-11:03 UTC" in text  # 10:59:01 start floored - 1 min ... 11:00:10 + 3 min
    row = {line.split("  ")[1].strip(): line for line in lines if line.startswith("  ") and "  " in line[2:]}
    assert "exact" in row["gpt-4.1: input tokens"] and "exact" in row["gpt-4.1: output tokens"]
    assert "exact" in row["text-embedding-3-large: input tokens"]
    assert "2 throttled (429)" in row["gpt-4.1: model requests by status"]
    assert "2 more 200s: CU's internal calls" in row["gpt-4.1: model requests by status"]
    assert "exact" in row["CU analyze calls"] and "5" in row["CU result polls"]
    assert "exact" in row["pages (ProcessedDocumentPages)"]
    assert "exact" in row["gpt-4.1: model cost USD (Azure estimate, preview)"]
    # ledger 0 failed lines, Azure 2 in total, then the split by operation (zero rows left out)
    assert re.search(r"lines\)\s+0\s+2\s+2 chatcompletions_create;", row["client errors (4xx; ledger: failed lines)"])
    assert "Evals_Availability" not in text
    assert RID not in text and "acct" not in text  # ids and names are used, never printed
    query = next(p for path, p in arm.calls if p.get("metricnames") == "ModelRequests")
    assert query["$filter"] == "ModelDeploymentName eq '*' and StatusCode eq '*'" and query["interval"] == "PT1M"


def test_metrics_resource_from_env_skips_discovery(tmp_path, monkeypatch):
    monkeypatch.setenv("FOUNDRY_RESOURCE_ID", RID)
    rid, how = metrics.resource_id(fakes.project(tmp_path), lambda path, params: pytest.fail("no lookup expected"))
    assert rid == RID and how == "from FOUNDRY_RESOURCE_ID"


def test_metrics_says_cleanly_when_the_cli_sign_in_expired(tmp_path, monkeypatch):
    class Expired(Exception):
        pass

    class Cred:
        def get_token(self, scope):
            raise Expired("AADSTS700082: The refresh token has expired. Run 'az login' for tenant 1111-secret")

    monkeypatch.setattr("fops.foundry.make_credential", lambda project: Cred())
    with pytest.raises(metrics.MetricsError) as err:
        metrics.arm_fetch(fakes.project(tmp_path))
    assert "missing or has expired" in str(err.value) and "secret" not in str(err.value)
    assert "fops never does" in str(err.value)


def test_metrics_with_an_empty_ledger(tmp_path):
    lines = []
    assert metrics.run(fakes.project(tmp_path), Prices.load(), out=lines.append, fetch=FakeArm()) == 1
    assert "empty" in lines[0]


# -- viewer -------------------------------------------------------------------------------------------------------------
def test_viewer_default_path_and_a_build_from_the_committed_cache(tmp_path):
    from datetime import date

    from fops import viewer

    project = config.load(fakes.ROOT, load_env=False)
    assert viewer.default_out(project.root, date(2026, 12, 4)).as_posix().endswith(
        ".log/report/2026-12-04-supplier-inbox-run.html")
    path, payload = viewer.write(project, tmp_path / "run.html")
    html = path.read_text(encoding="utf-8")
    assert html.startswith("<!doctype html>") and "fops viewer" in html
    assert len(payload["emails"]) == 30 and len(payload["ledger"]) == len(ledger.read(project.ledger_path))
