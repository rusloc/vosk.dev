"""Append-only ledger of every paid or write call, with a hard per-run spend cap.

One JSON line per call: when, which run, which stage and item, what operation on which model or analyzer, the cache
key, the outcome, the service's usage object and the cost worked out from prices.toml. No prompt, email text,
credential or endpoint is written. The file sits in the committed cache/ folder and is never rewritten.
"""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class SpendCapReached(RuntimeError):
    pass


def new_run_id() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(2)


class Ledger:
    def __init__(self, path: Path, cap_usd: float, run_id: str | None = None):
        self.path = path
        self.cap_usd = cap_usd
        self.run_id = run_id or new_run_id()
        self.spent_usd = 0.0
        self.calls = 0

    def authorize(self, worst_usd: float) -> None:
        """Refuse a call whose worst case would take this run past its cap."""
        if self.spent_usd + worst_usd > self.cap_usd + 1e-9:
            raise SpendCapReached(
                f"spend cap: spent {self.spent_usd:.4f} + next call up to {worst_usd:.4f} > cap {self.cap_usd:.2f} USD"
            )

    def record(self, *, cost_usd: float | None, worst_usd: float, **entry: Any) -> dict[str, Any]:
        """Append one line. A call with no computable cost counts at its worst-case estimate."""
        counted = worst_usd if cost_usd is None else cost_usd
        self.spent_usd += counted
        self.calls += 1
        line = {
            "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "run_id": self.run_id,
            **entry,
            "cost_usd": None if cost_usd is None else round(cost_usd, 6),
            "counted_usd": round(counted, 6),
            "prices": "fops/prices.toml (unverified)",
        }
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(line, ensure_ascii=False, sort_keys=True) + "\n")
        return line


def read(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
