"""What a stage module gets: the project, the cache, prices, an item filter and (only under --go) the Foundry door.

A stage module (named in fops.toml) exposes:
    plan(ctx) -> fops.plan.StagePlan      offline: no network, no Azure import
    run(ctx, plan) -> list[str]                 makes the plan's uncached calls through ctx.foundry; returns report lines
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from fops.cache import Store
from fops.config import Project
from fops.prices import Prices


@dataclass
class Context:
    project: Project
    store: Store
    prices: Prices
    only: set[str] | None = None
    foundry: Any = None  # fops.foundry.Foundry, set by the CLI only for a --go run

    def wanted(self, item: str) -> bool:
        return self.only is None or item in self.only

    def stage_config(self, name: str) -> dict[str, Any]:
        return self.project.stage(name)
