"""Price table and cost arithmetic for plans and the ledger (all USD)."""

from __future__ import annotations

import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

PRICES_PATH = Path(__file__).with_name("prices.toml")
PAGE_KEYS = ("documentPagesStandard", "documentPagesBasic", "documentPagesMinimal")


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
        """`input_tokens` includes the cached ones (as both the Responses API and CU report it)."""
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
        """Cost of one analyze call from its `usage` object: pages + contextualization + completion tokens.

        CU's `<model>-input` already includes `<model>-cached-input` (Azure's InputTokens metric equals the sum of the
        `-input` values alone, 12-03), so the fresh part is input minus cached, at the input rate."""
        c = self.cu
        pages = (
            usage.get("documentPagesStandard", 0) * c["document_pages_standard_per_1k"]
            + usage.get("documentPagesBasic", 0) * c["document_pages_basic_per_1k"]
            + usage.get("documentPagesMinimal", 0) * c["document_pages_minimal_per_1k"]
        ) / 1000
        ctx = usage.get("contextualizationTokens", 0) * c["contextualization_per_1m"] / 1_000_000
        tokens = sum(
            self.tokens_usd(model, t.get("input", 0), t.get("output", 0), t.get("cached-input", 0))
            for model, t in cu_tokens(usage).items()
        )
        return pages + ctx + tokens

    def cu_estimate(self, pages: int, completion_model: str | None, *, worst: bool = False) -> float:
        """Estimate for one document: extraction (standard meter) and, for field analyzers, contextualization + tokens.

        With a token profile for the completion deployment ([content_understanding.token_profiles], measured from the
        ledger): the estimate uses the mean tokens per page and the observed cached share; the worst case is the observed
        maximum per page (every token fresh) times `worst_factor`. Without one: Learn's invoice example, worst case with
        the tokens doubled."""
        c = self.cu
        page_usd = pages * c["document_pages_standard_per_1k"] / 1000
        if not completion_model:
            return page_usd
        ctx_usd = pages * c["contextualization_tokens_per_page"] * c["contextualization_per_1m"] / 1_000_000
        prof = (c.get("token_profiles") or {}).get(completion_model)
        if prof is None:
            factor = 2 if worst else 1
            return page_usd + ctx_usd + self.tokens_usd(
                completion_model,
                pages * c["field_input_tokens_per_page"] * factor,
                pages * c["field_output_tokens_per_page"] * factor,
            )
        pre = "max_" if worst else ""
        tin = pages * prof[pre + "input_tokens_per_page"]
        cached = 0 if worst else round(tin * prof.get("cached_input_share", 0.0))
        usd = page_usd + ctx_usd + self.tokens_usd(completion_model, tin, pages * prof[pre + "output_tokens_per_page"],
                                                   cached)
        if prof.get("embedding_model"):
            usd += self.tokens_usd(prof["embedding_model"], pages * prof[pre + "embedding_tokens_per_page"], 0)
        return usd * c.get("worst_factor", 1.5) if worst else usd

    def ledger_usd(self, row: dict[str, Any]) -> float | None:
        """A ledger line repriced from its recorded usage with today's prices.toml; None when it can't be priced.

        Lines stay as written (the ledger is append-only); this is how `fops runs` and the viewer show what the same
        usage costs after a pricing fix. A line with no usage (an error, a throttle) keeps its recorded cost_usd, or,
        when that is blank, the worst case the spend cap counted (a failed operation may still have billed)."""
        usage = row.get("usage")
        if row.get("status") == "ok" and usage is not None:
            try:
                if row.get("op") == "responses.create":
                    return round(self.response_usd(row["target"], usage), 6)
                if row.get("op") == "cu.analyze":
                    return round(self.cu_usd(usage), 6)
            except UnknownPrice:
                return None
            return 0.0
        return row.get("cost_usd") if row.get("cost_usd") is not None else row.get("counted_usd")


def split_token_key(key: str) -> tuple[str, str]:
    """'gpt-5.4-mini-cached-input' -> ('gpt-5.4-mini', 'cached-input'); CU reports tokens per model and kind.
    An embedding model comes as a bare name ('text-embedding-3-large', live usage 12-03): input tokens."""
    for kind in ("cached-input", "input", "output"):
        if key.endswith("-" + kind):
            return key[: -len(kind) - 1], kind
    if key.startswith("text-embedding-"):
        return key, "input"
    raise UnknownPrice(f"unrecognised token usage key {key!r}")


def cu_tokens(usage: dict[str, Any]) -> dict[str, dict[str, int]]:
    """CU usage tokens per model: {'gpt-4.1': {'input': ..., 'cached-input': ..., 'output': ...}} (input incl. cached)."""
    out: dict[str, dict[str, int]] = {}
    for key, count in (usage.get("tokens") or {}).items():
        model, kind = split_token_key(key)
        acc = out.setdefault(model, {})
        acc[kind] = acc.get(kind, 0) + int(count or 0)
    return out


def cu_pages(usage: dict[str, Any]) -> int:
    return sum(int(usage.get(k) or 0) for k in PAGE_KEYS)
