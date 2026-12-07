"""fops core: env loader, cache keys, plan arithmetic and digest, prices, ledger and the guarded client."""

from __future__ import annotations

import json
import os

import pytest

from fops import envfile, ledger
from fops.cache import Store, make_key
from fops.foundry import Foundry, PaidCallRefused
from fops.plan import PlannedCall, StagePlan, render
from fops.prices import Prices, split_token_key
from fops.tests import fakes


# -- env file -------------------------------------------------------------------------------------------------------
def test_envfile_parse_forms():
    text = '# c\nA=1\nexport B="two words"\nC=\'x=y\'\nD=val # note\n\nnot a line\n'
    assert envfile.parse(text) == {"A": "1", "B": "two words", "C": "x=y", "D": "val"}


def test_envfile_load_keeps_process_env_and_returns_names_only(tmp_path, monkeypatch, capsys):
    f = tmp_path / "x.env"
    f.write_text("FCTL_T1=secret-1\nFCTL_T2=secret-2\n", encoding="utf-8")
    monkeypatch.setenv("FCTL_T1", "from-shell")
    monkeypatch.delenv("FCTL_T2", raising=False)
    names = envfile.load(f)
    assert names == ["FCTL_T2"]
    assert os.environ["FCTL_T1"] == "from-shell" and os.environ["FCTL_T2"] == "secret-2"
    assert "secret" not in capsys.readouterr().out
    monkeypatch.delenv("FCTL_T2")
    assert envfile.load(tmp_path / "missing.env") == []


# -- cache ------------------------------------------------------------------------------------------------------------
def test_key_is_order_independent_and_input_sensitive():
    a = make_key({"model": "m", "input": "x", "params": {"a": 1, "b": 2}})
    assert a == make_key({"params": {"b": 2, "a": 1}, "input": "x", "model": "m"})
    assert a != make_key({"model": "m", "input": "y", "params": {"a": 1, "b": 2}})
    assert a != make_key({"model": "m2", "input": "x", "params": {"a": 1, "b": 2}})


def test_store_hits_only_on_same_key(tmp_path):
    s = Store(tmp_path)
    s.put("triage", "em-001", "k1", {"triage": {"type": "quote"}})
    assert s.get("triage", "em-001", "k1")["triage"]["type"] == "quote"
    assert s.get("triage", "em-001", "k2") is None
    assert s.items("triage") == ["em-001"]


# -- plan -------------------------------------------------------------------------------------------------------------
def _plan(cached_second: bool = False) -> StagePlan:
    return StagePlan("s", calls=[
        PlannedCall("s", "a", "responses.create", "m", "k1", False, est_usd=0.01, max_usd=0.02),
        PlannedCall("s", "b", "cu.analyze", "prebuilt-invoice", "k2", cached_second, pages=3, est_usd=0.03, max_usd=0.05),
        PlannedCall("s", "x", "cu.create_analyzer", "x", "k3", False),
    ])


def test_plan_totals_skip_cached_and_count_pages_of_paid_calls_only():
    t = _plan().totals()
    assert (t["items"], t["cached"], t["calls"], t["paid_calls"], t["pages"]) == (3, 0, 3, 2, 3)
    assert t["est_usd"] == pytest.approx(0.04) and t["max_usd"] == pytest.approx(0.07)
    t2 = _plan(cached_second=True).totals()
    assert (t2["cached"], t2["paid_calls"], t2["pages"]) == (1, 1, 0)
    assert t2["max_usd"] == pytest.approx(0.02)


def test_digest_tracks_exactly_what_would_run():
    assert _plan().digest() == _plan().digest()
    assert _plan().digest() != _plan(cached_second=True).digest()
    not_final = _plan()
    not_final.final = False
    assert not_final.digest() != _plan().digest()
    assert "digest" not in render(not_final, 1.0) and "NOT FINAL" in render(not_final, 1.0)


# -- prices -----------------------------------------------------------------------------------------------------------
def test_token_arithmetic():
    p = Prices.load()
    assert p.tokens_usd("gpt-5.4-nano", 1_000_000, 0) == pytest.approx(0.20)
    assert p.tokens_usd("gpt-5.4-nano", 0, 1_000_000) == pytest.approx(1.25)
    usage = {"input_tokens": 2000, "input_tokens_details": {"cached_tokens": 1000}, "output_tokens": 1000}
    assert p.response_usd("gpt-5.4-mini", usage) == pytest.approx((1000 * 0.825 + 1000 * 0.0825 + 1000 * 4.95) / 1e6)


def test_cu_usage_cost_matches_learn_usage_shape():
    p = Prices.load()
    usage = {"documentPagesStandard": 2, "contextualizationTokens": 2000,
             "tokens": {"gpt-5.4-mini-input": 10400, "gpt-5.4-mini-output": 360}}
    expect = 2 * 5 / 1000 + 2000 / 1e6 + (10400 * 0.825 + 360 * 4.95) / 1e6
    assert p.cu_usd(usage) == pytest.approx(expect)
    assert split_token_key("gpt-5.4-mini-cached-input") == ("gpt-5.4-mini", "cached-input")
    # prebuilt-invoice usage as recorded live on 12-03: bare embedding key + cached input, which `-input` includes
    live = {"documentPagesStandard": 1, "contextualizationTokens": 1000,
            "tokens": {"gpt-4.1-cached-input": 6912, "gpt-4.1-input": 10894, "gpt-4.1-output": 736,
                       "text-embedding-3-large": 721}}
    fresh = 10894 - 6912
    assert p.cu_usd(live) == pytest.approx(
        5 / 1000 + 1000 / 1e6 + (fresh * 2.42 + 6912 * 0.605 + 736 * 9.68 + 721 * 0.157) / 1e6)
    assert p.cu_estimate(4, None) == pytest.approx(0.02)  # layout: pages only
    assert p.cu_estimate(1, "gpt-5.4-mini", worst=True) > p.cu_estimate(1, "gpt-5.4-mini")


def test_unknown_model_has_no_price():
    with pytest.raises(KeyError):
        Prices.load().tokens_usd("gpt-9", 1, 1)


# -- ledger and the guarded client -------------------------------------------------------------------------------------
def test_paid_call_refused_without_go(tmp_path):
    ctx = fakes.context(tmp_path)
    oa = fakes.FakeOpenAI(lambda r: fakes.response({}))
    f = Foundry(ctx.project, ctx.prices, credential=object(), projects_client=object(), openai_client=oa)
    with pytest.raises(PaidCallRefused):
        f.respond(stage="t", item="em-001", key="k", max_usd=0.01, request={"model": "gpt-5.4-nano"})
    assert oa.requests == [] and not ctx.project.ledger_path.exists()


def test_paid_call_goes_to_ledger_without_content(tmp_path):
    ctx = fakes.context(tmp_path)
    oa = fakes.FakeOpenAI(lambda r: fakes.response({"ok": True}))
    f = fakes.foundry(ctx, openai=oa)
    f.respond(stage="triage", item="em-001", key="k", max_usd=0.01,
              request={"model": "gpt-5.4-nano", "input": "SECRET BODY TEXT"})
    lines = ledger.read(ctx.project.ledger_path)
    assert len(lines) == 1 and lines[0]["status"] == "ok" and lines[0]["op"] == "responses.create"
    assert lines[0]["cost_usd"] == pytest.approx((1000 * 0.20 + 300 * 1.25) / 1e6)
    assert "SECRET" not in ctx.project.ledger_path.read_text(encoding="utf-8")


def test_spend_cap_stops_before_the_call(tmp_path):
    ctx = fakes.context(tmp_path)
    oa = fakes.FakeOpenAI(lambda r: fakes.response({}))
    f = fakes.foundry(ctx, openai=oa, cap=0.015)
    f.respond(stage="t", item="1", key="k", max_usd=0.01, request={"model": "gpt-5.4-nano"})
    with pytest.raises(ledger.SpendCapReached):
        f.respond(stage="t", item="2", key="k", max_usd=0.0149, request={"model": "gpt-5.4-nano"})
    assert len(oa.requests) == 1


def test_failed_call_is_recorded_at_worst_case(tmp_path):
    ctx = fakes.context(tmp_path)

    def boom(_):
        raise RuntimeError("service said: SECRET")

    f = fakes.foundry(ctx, openai=fakes.FakeOpenAI(boom))
    with pytest.raises(RuntimeError):
        f.respond(stage="t", item="1", key="k", max_usd=0.02, request={"model": "gpt-5.4-nano"})
    line = ledger.read(ctx.project.ledger_path)[0]
    assert line["status"] == "error" and line["error"] == "RuntimeError" and line["counted_usd"] == 0.02
    assert f.ledger.spent_usd == pytest.approx(0.02)
    assert "SECRET" not in json.dumps(line)


def test_isolated_profile_dir(tmp_path, monkeypatch):
    from fops.foundry import use_isolated_profile

    ctx = fakes.context(tmp_path)
    monkeypatch.setenv("AZURE_CONFIG_DIR", "restored-after-test")
    monkeypatch.setenv("FOPS_AZURE_CONFIG_DIR", str(tmp_path / "az"))
    assert use_isolated_profile(ctx.project) == tmp_path / "az"
    assert os.environ["AZURE_CONFIG_DIR"] == str(tmp_path / "az")
    monkeypatch.delenv("FOPS_AZURE_CONFIG_DIR")
    assert ctx.project.azure_config_dir.name == ".azure-foundry"
