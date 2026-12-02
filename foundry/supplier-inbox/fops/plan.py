"""Plans: the exact paid or write calls a stage would make, their pages and cost, and the digest that --go must echo."""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass, field


@dataclass(frozen=True)
class PlannedCall:
    stage: str
    item: str  # email or document id, or analyzer id for a setup call
    op: str  # responses.create | cu.analyze | cu.create_analyzer
    target: str  # deployment name or analyzer id
    key: str  # cache key; a cached call is skipped
    cached: bool
    pages: int = 0
    est_usd: float = 0.0
    max_usd: float = 0.0
    note: str = ""


@dataclass
class StagePlan:
    stage: str
    calls: list[PlannedCall] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    final: bool = True  # False: an input it depends on isn't cached yet, so routing is an estimate

    @property
    def to_run(self) -> list[PlannedCall]:
        return [c for c in self.calls if not c.cached]

    @property
    def paid(self) -> list[PlannedCall]:
        return [c for c in self.to_run if c.op != "cu.create_analyzer"]

    def totals(self) -> dict[str, float]:
        run = self.to_run
        return {
            "items": len(self.calls),
            "cached": len(self.calls) - len(run),
            "calls": len(run),
            "paid_calls": len(self.paid),
            "pages": sum(c.pages for c in self.paid),
            "est_usd": sum(c.est_usd for c in run),
            "max_usd": sum(c.max_usd for c in run),
        }

    def digest(self) -> str:
        """Short hash of exactly what would run; --go must repeat it, so a changed plan needs a fresh look."""
        body = [[c.stage, c.item, c.op, c.target, c.key] for c in self.to_run]
        raw = json.dumps({"final": self.final, "calls": body}, sort_keys=True)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:10]

    def as_dict(self) -> dict:
        return {"stage": self.stage, "final": self.final, "digest": self.digest(), "totals": self.totals(),
                "notes": self.notes, "calls": [asdict(c) for c in self.calls]}


def render(plan: StagePlan, cap_usd: float, *, verbose: bool = True) -> str:
    t = plan.totals()
    lines = [f"== {plan.stage}: {t['items']} items, {t['cached']} cached (zero calls), {t['calls']} to call"]
    if verbose:
        for c in plan.calls:
            state = "cached" if c.cached else "CALL"
            pages = f"{c.pages}p" if c.pages else "  "
            lines.append(
                f"   {state:6} {c.item:16} {c.op:18} {c.target:16} {pages:>3}  est {c.est_usd:.4f}  max {c.max_usd:.4f}"
                + (f"  {c.note}" if c.note else "")
            )
    lines.append(
        f"   total: {t['paid_calls']} paid calls, {t['pages']} pages, est {t['est_usd']:.4f} USD, "
        f"max {t['max_usd']:.4f} USD (cap {cap_usd:.2f} per run)"
    )
    for n in plan.notes:
        lines.append(f"   note: {n}")
    if not plan.final:
        lines.append("   NOT FINAL: depends on uncached inputs; --go is refused until they exist.")
    elif t["calls"]:
        lines.append(f"   digest {plan.digest()}  (pass it as --go {plan.digest()} to run exactly this)")
    return "\n".join(lines)
