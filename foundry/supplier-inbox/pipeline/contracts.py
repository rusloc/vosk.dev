"""Load the data-contract JSON Schemas and validate against them.

The validator covers the subset the schemas use: type (one or a list), enum, properties, required,
additionalProperties (false or a schema) and items. The same files go to the model as strict structured output and,
later, to the site.
"""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path
from typing import Any

SCHEMA_DIR = Path(__file__).with_name("schemas")

_TYPES = {
    "object": lambda v: isinstance(v, dict),
    "array": lambda v: isinstance(v, list),
    "string": lambda v: isinstance(v, str),
    "boolean": lambda v: isinstance(v, bool),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "null": lambda v: v is None,
}


@cache
def load(name: str) -> dict[str, Any]:
    return json.loads((SCHEMA_DIR / f"{name}.schema.json").read_text(encoding="utf-8"))


def errors(instance: Any, schema: dict[str, Any], path: str = "$") -> list[str]:
    out: list[str] = []
    types = schema.get("type")
    if types is not None:
        types = [types] if isinstance(types, str) else types
        if not any(_TYPES[t](instance) for t in types):
            return [f"{path}: expected {'|'.join(types)}, got {type(instance).__name__}"]
    if "enum" in schema and instance not in schema["enum"]:
        out.append(f"{path}: {instance!r} not in enum")
    if isinstance(instance, dict):
        props = schema.get("properties", {})
        for name in schema.get("required", []):
            if name not in instance:
                out.append(f"{path}: missing {name}")
        extra = schema.get("additionalProperties", True)
        for name, value in instance.items():
            if name in props:
                out += errors(value, props[name], f"{path}.{name}")
            elif extra is False:
                out.append(f"{path}: unexpected {name}")
            elif isinstance(extra, dict):
                out += errors(value, extra, f"{path}.{name}")
    if isinstance(instance, list) and "items" in schema:
        for i, value in enumerate(instance):
            out += errors(value, schema["items"], f"{path}[{i}]")
    return out


def check(instance: Any, name: str) -> None:
    errs = errors(instance, load(name))
    if errs:
        raise ValueError(f"{name} schema: " + "; ".join(errs[:5]))
