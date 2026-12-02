"""Price table and cost arithmetic for plans and the ledger (all USD)."""

from __future__ import annotations

import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

PRICES_PATH = Path(__file__).with_name("prices.toml")


class UnknownPrice(KeyError):
    pass


@dataclass
class Prices:
    raw: dict[str, Any]

    @classmethod
    def load(cls, path: Path = PRICES_PATH) -> "Prices":
        return cls(tomllib.loads(path.read_text(encoding="utf-8")))

    def model(self, name: str) -> dict[str, Any]:
        try:
            return self.raw["models"][name]
        except KeyError:
            raise UnknownPrice(f"no price for model {name!r} in {PRICES_PATH.name}") from None

    @property
    def cu(self) -> dict[str, Any]:
        return self.raw["content_understanding"]

    def tokens_usd(self, model: str, input_tokens: int, output_tokens: int, cached_input_tokens: int = 0) -> float:
        p = self.model(model)
        fresh = max(input_tokens - cached_input_tokens, 0)
        return (
            fresh * p["input_per_1m"] + cached_input_tokens * p["cached_input_per_1m"] + output_tokens * p["output_per_1m"]
        ) / 1_000_000

    def response_usd(self, model: str, usage: dict[str, Any]) -> float:
        """Cost of one Responses call from its `usage` object (reasoning tokens are part of output_tokens)."""
        cached = (usage.get("input_tokens_details") or {}).get("cached_tokens") or 0
        return self.tokens_usd(model, usage.get("input_tokens", 0), usage.get("output_tokens", 0), cached)

    def cu_usd(self, usage: dict[str, Any]) -> float:
        """Cost of one analyze call from its `usage` object: pages + contextualization + completion tokens."""
        c = self.cu
        pages = (
            usage.get("documentPagesStandard", 0) * c["document_pages_standard_per_1k"]
            + usage.get("documentPagesBasic", 0) * c["document_pages_basic_per_1k"]
            + usage.get("documentPagesMinimal", 0) * c["document_pages_minimal_per_1k"]
        ) / 1000
        ctx = usage.get("contextualizationTokens", 0) * c["contextualization_per_1m"] / 1_000_000
        tokens = 0.0
        for key, count in (usage.get("tokens") or {}).items():
            model, kind = split_token_key(key)
            p = self.model(model)
            rate = {"input": p["input_per_1m"], "cached-input": p["cached_input_per_1m"], "output": p["output_per_1m"]}[kind]
            tokens += count * rate / 1_000_000
        return pages + ctx + tokens

    def cu_estimate(self, pages: int, completion_model: str | None, *, worst: bool = False) -> float:
        """Estimate for one document: extraction (standard meter) and, for field analyzers, contextualization + tokens."""
        c = self.cu
        usd = pages * c["document_pages_standard_per_1k"] / 1000
        if completion_model:
            factor = 2 if worst else 1
            usd += pages * c["contextualization_tokens_per_page"] * c["contextualization_per_1m"] / 1_000_000
            usd += self.tokens_usd(
                completion_model,
                pages * c["field_input_tokens_per_page"] * factor,
                pages * c["field_output_tokens_per_page"] * factor,
            )
        return usd


def split_token_key(key: str) -> tuple[str, str]:
    """'gpt-5.4-mini-cached-input' -> ('gpt-5.4-mini', 'cached-input'); CU reports tokens per model and kind."""
    for kind in ("cached-input", "input", "output"):
        if key.endswith("-" + kind):
            return key[: -len(kind) - 1], kind
    raise UnknownPrice(f"unrecognised token usage key {key!r}")
