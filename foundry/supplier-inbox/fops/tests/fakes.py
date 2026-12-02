"""Offline fakes for the Foundry clients and a test project bound to a temporary cache. No network anywhere."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Callable

from fops import config
from fops.cache import Store
from fops.context import Context
from fops.foundry import Foundry
from fops.ledger import Ledger
from fops.prices import Prices

ROOT = Path(__file__).resolve().parents[2]
_LOAD = config.load  # bound at import, so a test that patches config.load still gets the real project


def project(tmp: Path) -> config.Project:
    p = _LOAD(ROOT, load_env=False)
    raw = copy.deepcopy(p.raw)
    raw["project"]["cache_dir"] = str(tmp / "cache")
    return config.Project(root=p.root, raw=raw)


def context(tmp: Path, only: set[str] | None = None) -> Context:
    p = project(tmp)
    return Context(project=p, store=Store(p.cache_dir), prices=Prices.load(), only=only)


class _Obj:
    def __init__(self, data: dict[str, Any]):
        self._data = data

    def model_dump(self, mode: str = "json") -> dict[str, Any]:
        return copy.deepcopy(self._data)


USAGE = {"input_tokens": 1000, "input_tokens_details": {"cached_tokens": 0}, "output_tokens": 300,
         "output_tokens_details": {"reasoning_tokens": 200}, "total_tokens": 1300}


def response(payload: dict[str, Any], usage: dict[str, Any] = USAGE) -> dict[str, Any]:
    return {"id": "resp_fake", "model": "gpt-5.4-nano", "status": "completed", "usage": usage,
            "output": [{"type": "reasoning", "summary": []},
                       {"type": "message", "content": [{"type": "output_text", "text": json.dumps(payload)}]}]}


class FakeOpenAI:
    """responses.create(**request) -> an object with model_dump(); answer(request) builds the payload."""

    def __init__(self, answer: Callable[[dict[str, Any]], dict[str, Any]]):
        self.requests: list[dict[str, Any]] = []
        self.responses = self
        self._answer = answer

    def create(self, **request: Any) -> _Obj:
        self.requests.append(request)
        return _Obj(self._answer(request))


class _Poller:
    def __init__(self, result: dict[str, Any], usage: dict[str, Any]):
        self._result, self.usage, self.operation_id = result, usage, "op-fake"

    def result(self, timeout: float | None = None) -> dict[str, Any]:
        return copy.deepcopy(self._result)


CU_USAGE = {"documentPagesStandard": 1, "contextualizationTokens": 1000,
            "tokens": {"gpt-5.4-mini-input": 5000, "gpt-5.4-mini-output": 200}}


class FakeCU:
    def __init__(self, contents: Callable[[str, bytes], dict[str, Any]], analyzers: dict[str, dict] | None = None):
        self.analyze_calls: list[str] = []
        self.created: list[str] = []
        self.analyzers = analyzers if analyzers is not None else {}
        self._contents = contents

    def begin_analyze_binary(self, *, analyzer_id: str, binary_input: bytes, content_type: str) -> _Poller:
        self.analyze_calls.append(analyzer_id)
        content = self._contents(analyzer_id, binary_input)
        return _Poller({"analyzerId": analyzer_id, "contents": [content]}, CU_USAGE)

    def get_analyzer(self, analyzer_id: str) -> dict[str, Any]:
        from azure.core.exceptions import ResourceNotFoundError

        if analyzer_id not in self.analyzers:
            raise ResourceNotFoundError("not found")
        return self.analyzers[analyzer_id]

    def begin_create_analyzer(self, *, analyzer_id: str, resource: dict[str, Any], allow_replace: bool) -> _Poller:
        self.created.append(analyzer_id)
        self.analyzers[analyzer_id] = {**resource, "analyzerId": analyzer_id, "status": "ready"}
        return _Poller(self.analyzers[analyzer_id], {})


def foundry(ctx: Context, *, openai: Any = None, cu: Any = None, cap: float = 1.0, allow_paid: bool = True) -> Foundry:
    led = Ledger(ctx.project.ledger_path, cap)
    return Foundry(ctx.project, ctx.prices, ledger=led, allow_paid=allow_paid, credential=object(),
                   projects_client=object(), openai_client=openai, cu_client=cu)
