"""cu-defaults plan / digest / gate and the throttle retry of the guarded client, offline: no network anywhere."""

from __future__ import annotations

import json
import re

import pytest
from azure.core.exceptions import HttpResponseError

from fops import cu_defaults, ledger
from fops.prices import Prices
from fops.tests import fakes

TARGET = {"gpt-5.4-mini": "gpt-5.4-mini", "prebuilt-analyzer-completion": "gpt-4.1"}


class _Resp:
    def __init__(self, status: int, body: dict, headers: dict | None = None):
        self.status_code, self.reason, self.headers, self._body = status, "x", headers or {}, body

    def json(self):
        return self._body

    def text(self, encoding=None):
        return json.dumps(self._body)


def _err(status: int, body: dict, headers: dict | None = None) -> HttpResponseError:
    return HttpResponseError(message="service said: SECRET", response=_Resp(status, body, headers))


class FakeDefaultsCU:
    def __init__(self, current: dict | None):
        self.current, self.patches = current, []

    def get_defaults(self):
        if self.current is None:
            raise _err(400, {"error": {"code": "InvalidRequest", "innererror": {"code": "DefaultsNotSet"}}})
        return {"modelDeployments": dict(self.current)}

    def update_defaults(self, body):
        self.patches.append(body)
        self.current = {**(self.current or {}), **body["modelDeployments"]}
        return {"modelDeployments": dict(self.current)}


def test_plan_patches_only_differing_keys_and_digest_tracks_live_values():
    p = cu_defaults.plan({"gpt-5.4-mini": "gpt-5.4-mini", "other": "x"}, TARGET)
    assert p.patch == {"prebuilt-analyzer-completion": "gpt-4.1"}
    assert [r[3] for r in p.rows][:2] == ["same", "SET"] and "kept" in p.rows[2][3]
    assert p.digest() == cu_defaults.plan({"gpt-5.4-mini": "gpt-5.4-mini"}, TARGET).digest()  # extra keys don't count
    assert p.digest() != cu_defaults.plan({}, TARGET).digest()
    assert p.digest() != cu_defaults.plan({"gpt-5.4-mini": "old", "prebuilt-analyzer-completion": "x"}, TARGET).digest()
    assert cu_defaults.plan(TARGET, TARGET).patch == {}


def test_target_comes_from_fops_toml(tmp_path):
    t = cu_defaults.target(fakes.project(tmp_path))
    assert t["prebuilt-analyzer-completion"] == "gpt-4.1" and t["prebuilt-analyzer-embedding"] == "text-embedding-3-large"


def _run(tmp_path, cu, go=None):
    ctx = fakes.context(tmp_path)
    f = fakes.foundry(ctx, cu=cu, allow_paid=False)
    f.ledger = None
    lines: list[str] = []
    code = cu_defaults.run(ctx.project, Prices.load(), go, out=lines.append, foundry=f)
    return code, "\n".join(lines), ctx


def test_defaults_not_set_plans_every_key_without_writing(tmp_path):
    cu = FakeDefaultsCU(None)
    code, out, ctx = _run(tmp_path, cu)
    assert code == 0 and cu.patches == [] and not ctx.project.ledger_path.exists()
    assert out.count(" SET") == len(cu_defaults.target(ctx.project)) and re.search(r"--go [0-9a-f]{10}", out)


def test_wrong_digest_refused_right_digest_patches_and_logs(tmp_path):
    cu = FakeDefaultsCU({"gpt-5.4-mini": "gpt-5.4-mini"})
    code, out, _ = _run(tmp_path, cu, go="0000000000")
    assert code == 2 and "refused" in out and cu.patches == []
    digest = re.search(r"--go ([0-9a-f]{10})", _run(tmp_path, cu)[1]).group(1)
    code, out, ctx = _run(tmp_path, cu, go=digest)
    assert code == 0 and len(cu.patches) == 1 and "gpt-5.4-mini" not in cu.patches[0]["modelDeployments"]
    line = ledger.read(ctx.project.ledger_path)[0]
    assert line["op"] == "cu.update_defaults" and line["status"] == "ok" and line["counted_usd"] == 0
    assert _run(tmp_path, cu)[1].count("nothing to set") == 1


class _ThrottledCU(fakes.FakeCU):
    def __init__(self, errors):
        super().__init__(lambda a, b: {"markdown": "", "fields": {}})
        self.errors = list(errors)

    def begin_analyze_binary(self, **kw):
        if self.errors:
            self.analyze_calls.append("throttled")
            raise self.errors.pop(0)
        return super().begin_analyze_binary(**kw)


def test_throttled_analyze_waits_and_retries(tmp_path):
    ctx = fakes.context(tmp_path)
    cu = _ThrottledCU([
        _err(429, {"error": {"code": "TooManyRequests"}}, {"Retry-After": "7"}),
        _err(200, {"status": "Failed", "error": {"code": "InternalServerError",
                                                  "innererror": {"code": "ModelRateLimitExceeded"}}}),
    ])
    f = fakes.foundry(ctx, cu=cu)
    waits: list[float] = []
    f._sleep = waits.append
    f.analyze(stage="read-docs", item="D01", key="k", analyzer_id="prebuilt-invoice", data=b"%PDF", max_usd=0.05)
    assert waits == [7.0, 40] and len(cu.analyze_calls) == 3
    lines = ledger.read(ctx.project.ledger_path)
    assert [x["status"] for x in lines] == ["throttled", "throttled", "ok"]
    assert lines[0]["counted_usd"] == 0 and lines[1]["counted_usd"] == 0.05  # 429 refused vs failed operation
    assert "SECRET" not in ctx.project.ledger_path.read_text(encoding="utf-8")


def test_other_errors_are_not_retried_and_throttling_gives_up(tmp_path):
    ctx = fakes.context(tmp_path)
    cu = _ThrottledCU([_err(400, {"error": {"code": "InvalidRequest"}})])
    f = fakes.foundry(ctx, cu=cu)
    f._sleep = lambda s: pytest.fail("slept on a non-throttling error")
    with pytest.raises(HttpResponseError):
        f.analyze(stage="s", item="D01", key="k", analyzer_id="prebuilt-layout", data=b"%PDF", max_usd=0.01)
    cu = _ThrottledCU([_err(429, {}) for _ in range(5)])
    f = fakes.foundry(ctx, cu=cu)
    f._sleep = lambda s: None
    with pytest.raises(HttpResponseError):
        f.analyze(stage="s", item="D02", key="k", analyzer_id="prebuilt-layout", data=b"%PDF", max_usd=0.01)
    assert len(cu.analyze_calls) == 5
