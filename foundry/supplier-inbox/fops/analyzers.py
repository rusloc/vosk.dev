"""Custom Content Understanding analyzer definitions: JSON files in the project, named in fops.toml.

The definition hash goes into the analyzer's tags on create and into the cache key of every document it reads, so an
edited field description re-creates the analyzer and re-reads only the documents routed to it.
"""

from __future__ import annotations

import json
from typing import Any

from fops.cache import make_key
from fops.config import ConfigError, Project


def custom_ids(project: Project) -> list[str]:
    return sorted(project.cu.get("custom_analyzers", {}))


def is_custom(project: Project, analyzer_id: str) -> bool:
    return analyzer_id in project.cu.get("custom_analyzers", {})


def definition(project: Project, analyzer_id: str) -> tuple[dict[str, Any], str]:
    """The body to PUT (with tags) and its hash. The completion model comes from config, not the file."""
    rel = project.cu.get("custom_analyzers", {}).get(analyzer_id)
    if not rel:
        raise ConfigError(f"{analyzer_id} is not a custom analyzer in fops.toml")
    body = json.loads(project.path(rel).read_text(encoding="utf-8"))
    body["models"] = {"completion": project.cu["completion_model"]}
    sha = make_key(body)
    body["tags"] = {**body.get("tags", {}), "project": project.name, "definitionSha": sha}
    return body, sha


def live_sha(analyzer: dict[str, Any] | None) -> str | None:
    return ((analyzer or {}).get("tags") or {}).get("definitionSha")
