"""Load KEY=VALUE lines from an env file into os.environ. Never prints, logs or returns a value.

Process env wins over the file (setdefault), so CI and the shell can override. Supports blank lines, # comments,
an optional `export ` prefix and single or double quotes around the value.
"""

from __future__ import annotations

import os
from pathlib import Path


def parse(text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export ") :]
        name, value = line.split("=", 1)
        name, value = name.strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        if name:
            out[name] = value
    return out


def load(path: Path) -> list[str]:
    """Load the file if it exists; return the variable *names* it set (for doctor), never the values."""
    if not path.is_file():
        return []
    names = []
    for name, value in parse(path.read_text(encoding="utf-8-sig")).items():
        if name not in os.environ:
            os.environ[name] = value
            names.append(name)
    return names
