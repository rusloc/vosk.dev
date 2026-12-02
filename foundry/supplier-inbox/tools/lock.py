"""Print hashed requirement lines for exact pins, from the PyPI JSON API (no pip-tools / uv in this repo).

Usage (from foundry/supplier-inbox):
    python -I tools/lock.py pins.txt > body.txt

pins.txt holds one `name==version` per line: the complete resolved set (top-level pins plus every transitive one, e.g.
from `pip freeze` in a scratch venv where only the top-level pins were installed). For each pin it keeps the sha256 of
every file a CPython 3.12 install can pick on any OS: wheels tagged cp312, abi3, py3 or py2.py3, plus the sdist.
Paste the output under the header of requirements.lock. Reads the network; writes nothing.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request

_WHEEL = re.compile(r"-(?P<py>[^-]+)-(?P<abi>[^-]+)-(?P<plat>[^-]+)\.whl$")


def _py312_ok(filename: str) -> bool:
    if filename.endswith((".tar.gz", ".zip")):
        return True
    m = _WHEEL.search(filename)
    if not m:
        return False
    py_tags = m.group("py").split(".")
    abi = m.group("abi")
    if "cp312" in py_tags:
        return True
    if abi == "abi3":
        return any(t.startswith("cp3") and int(t[3:]) <= 12 for t in py_tags if t[3:].isdigit())
    return abi == "none" and any(t in ("py3", "py2", "py312") for t in py_tags)


def hashes(name: str, version: str) -> list[str]:
    url = f"https://pypi.org/pypi/{name}/{version}/json"
    with urllib.request.urlopen(url, timeout=60) as resp:  # noqa: S310 - fixed https host
        data = json.load(resp)
    out = sorted({f["digests"]["sha256"] for f in data["urls"] if _py312_ok(f["filename"])})
    if not out:
        raise SystemExit(f"no CPython 3.12 file for {name}=={version}")
    return out


def main(path: str) -> None:
    pins = []
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#"):
            name, version = line.split("==")
            pins.append((name.lower().replace("_", "-"), version))
    for name, version in sorted(pins):
        lines = [f"{name}=={version} \\"]
        hs = hashes(name, version)
        lines += [f"    --hash=sha256:{h}" + (" \\" if i < len(hs) - 1 else "") for i, h in enumerate(hs)]
        print("\n".join(lines))


if __name__ == "__main__":
    main(sys.argv[1])
