"""Custom Content Understanding analyzer definitions: JSON files in the project, named in fops.toml.

The definition hash goes into the analyzer's tags on create and into the cache key of every document it reads, so an
edited field description re-creates the analyzer and re-reads only the documents routed to it.
"""

from __future__ import annotations

import json
import re
from typing import Any

from fops.cache import make_key
from fops.config import ConfigError, Project

# CU rejects any other character in an analyzer id (live PUT 12-03: "The 'analyzerId' cannot contain '-'").
ID_PATTERN = re.compile(r"[A-Za-z0-9._]{1,64}")


def custom_ids(project: Project) -> list[str]:
    return sorted(project.cu.get("custom_analyzers", {}))


def is_custom(project: Project, analyzer_id: str) -> bool:
    return analyzer_id in project.cu.get("custom_analyzers", {})


def definition(project: Project, analyzer_id: str) -> tuple[dict[str, Any], str]:
    """The body to PUT (with tags) and its hash. The completion model comes from config, not the file."""
    rel = project.cu.get("custom_analyzers", {}).get(analyzer_id)
    if not rel:
        raise ConfigError(f"{analyzer_id} is not a custom analyzer in fops.toml")
    if not ID_PATTERN.fullmatch(analyzer_id):
        raise ConfigError(f"custom analyzer id {analyzer_id!r}: Content Understanding allows letters, digits, '.' and '_' only")
    body = json.loads(project.path(rel).read_text(encoding="utf-8"))
    body["models"] = {"completion": project.cu["completion_model"]}
    sha = make_key(body)
    body["tags"] = {**body.get("tags", {}), "project": project.name, "definitionSha": sha}
    return body, sha


def completion_deployment(project: Project, analyzer_id: str) -> str:
    """The deployment CU runs an analyzer's field extraction on. A custom analyzer names `completion_model`; a prebuilt
    one names the alias in `prebuilt_completion_alias` (prebuilt-invoice: prebuilt-analyzer-completion). Either name is
    resolved through [content_understanding.expected_defaults], the mapping `cu-defaults` sets on the resource."""
    cu = project.cu
    name = cu["completion_model"] if is_custom(project, analyzer_id) else cu.get("prebuilt_completion_alias")
    if not name:
        raise ConfigError("[content_understanding] prebuilt_completion_alias is not set in fops.toml")
    deployment = (cu.get("expected_defaults") or {}).get(name)
    if not deployment:
        raise ConfigError(f"{name!r} ({analyzer_id}) is not mapped in [content_understanding.expected_defaults]")
    return deployment


def live_sha(analyzer: dict[str, Any] | None) -> str | None:
    return ((analyzer or {}).get("tags") or {}).get("definitionSha")
