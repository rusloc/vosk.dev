"""Result cache (SPEC rule 6): one JSON file per stage item, valid only while its key matches.

The key is a hash of everything that decides the result: the input, the prompt or analyzer definition version, the
model or analyzer, the API version and the call parameters. A second run with nothing changed finds every key and
makes zero paid calls. Files live in the committed cache/ folder, so the site can replay them.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any


def canonical(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def make_key(payload: dict[str, Any]) -> str:
    return hashlib.sha256(canonical(payload).encode("utf-8")).hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_text(text: str) -> str:
    return sha256_bytes(text.encode("utf-8"))


class Store:
    def __init__(self, root: Path):
        self.root = root

    def path(self, stage: str, item: str) -> Path:
        return self.root / stage / f"{item}.json"

    def read(self, stage: str, item: str) -> dict[str, Any] | None:
        p = self.path(stage, item)
        if not p.is_file():
            return None
        return json.loads(p.read_text(encoding="utf-8"))

    def get(self, stage: str, item: str, key: str) -> dict[str, Any] | None:
        rec = self.read(stage, item)
        return rec if rec is not None and rec.get("key") == key else None

    def put(self, stage: str, item: str, key: str, record: dict[str, Any]) -> Path:
        p = self.path(stage, item)
        p.parent.mkdir(parents=True, exist_ok=True)
        body = {"key": key, **{k: v for k, v in record.items() if k != "key"}}
        p.write_text(json.dumps(body, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
        return p

    def items(self, stage: str) -> list[str]:
        folder = self.root / stage
        return sorted(p.stem for p in folder.glob("*.json")) if folder.is_dir() else []
