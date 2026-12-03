"""`cu-defaults`: set the Content Understanding default model mapping (model name or alias -> deployment name).

Target: [content_understanding.expected_defaults] in fops.toml (doctor checks the same table). Without --go it is a free
plan: GET the live mapping, print current vs target per key and a digest. With --go <digest> it sends one
`PATCH {resource}/contentunderstanding/defaults` (merge patch, only the keys that differ) and writes a ledger line.
The PATCH calls no model and costs nothing; Learn: concepts/models-deployments ("Set default deployments").
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from typing import Any, Callable

from fops import ledger
from fops.config import ConfigError, Project
from fops.prices import Prices


@dataclass
class DefaultsPlan:
    current: dict[str, str]
    target: dict[str, str]
    rows: list[tuple[str, str | None, str | None, str]] = field(default_factory=list)  # key, current, target, state

    @property
    def patch(self) -> dict[str, str]:
        return {k: v for k, v in self.target.items() if self.current.get(k) != v}

    def digest(self) -> str:
        """Hash of the live values of the target keys plus exactly what would be sent: either changing makes a new one."""
        raw = json.dumps({"current": {k: self.current.get(k) for k in self.target}, "patch": self.patch}, sort_keys=True)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:10]


def target(project: Project) -> dict[str, str]:
    mapping = project.cu.get("expected_defaults") or {}
    if not mapping or not all(isinstance(k, str) and isinstance(v, str) and v for k, v in mapping.items()):
        raise ConfigError("[content_understanding.expected_defaults] in fops.toml must map names to deployment names")
    return dict(mapping)


def plan(current: dict[str, str], wanted: dict[str, str]) -> DefaultsPlan:
    p = DefaultsPlan(current=dict(current), target=dict(wanted))
    for key, value in wanted.items():
        got = current.get(key)
        p.rows.append((key, got, value, "same" if got == value else "SET"))
    for key in sorted(set(current) - set(wanted)):
        p.rows.append((key, current[key], None, "kept (not in fops.toml; merge patch leaves it)"))
    return p


def render(p: DefaultsPlan) -> list[str]:
    width = max([len(r[0]) for r in p.rows] + [10])
    lines = [f"   {'key':{width}}  {'current':24} {'target':24} state"]
    for key, got, want, state in p.rows:
        lines.append(f"   {key:{width}}  {got or 'unmapped':24} {want or '-':24} {state}")
    return lines


def run(project: Project, prices: Prices, go: str | None, out: Callable[[str], None] = print,
        foundry: Any = None) -> int:
    from fops.foundry import Foundry  # here, so the offline parts of fops never import the Azure SDKs

    wanted = target(project)
    reader = foundry or Foundry(project, prices)
    current = (reader.cu_defaults() or {}).get("modelDeployments") or {}
    p = plan(current, wanted)
    out(f"cu-defaults: Content Understanding default model mapping (API {project.cu.get('api_version')}); "
        "GET only so far, nothing written")
    for line in render(p):
        out(line)
    if not p.patch:
        out("   nothing to set: the live mapping already matches fops.toml.")
        return 0
    digest = p.digest()
    out(f"   would send: PATCH /contentunderstanding/defaults with {len(p.patch)} key(s) (merge patch; calls no model, "
        "free)")
    if not go:
        out(f"   digest {digest}  (pass it as: python -m fops cu-defaults --go {digest})")
        return 0
    if go != digest:
        out(f"refused: --go {go} doesn't match this plan's digest {digest}. Read the plan above first.")
        return 2
    led = ledger.Ledger(project.ledger_path, project.spend_cap)
    writer = foundry or Foundry(project, prices, ledger=led, allow_paid=True)
    if foundry is not None:
        writer.ledger, writer.allow_paid = led, True
    result = writer.update_cu_defaults(model_deployments=p.patch, key=digest)
    after = (result or {}).get("modelDeployments") or {}
    out(f"   PATCH ok (run {led.run_id}, ledger {project.ledger_path.name}); mapping now:")
    for line in render(plan(after, wanted)):
        out(line)
    missing = [k for k, v in wanted.items() if after.get(k) != v]
    if missing:
        out(f"   WARNING: the service's answer still differs for: {', '.join(missing)}")
        return 1
    return 0
