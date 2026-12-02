"""Read the committed dataset (data/). Email files carry no labels; golden.jsonl is read only by checks and by plan
estimates for stages whose inputs aren't cached yet."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def emails(data_dir: Path) -> list[dict[str, Any]]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted((data_dir / "emails").glob("em-*.json"))]


def suppliers(data_dir: Path) -> list[dict[str, Any]]:
    return json.loads((data_dir / "suppliers.json").read_text(encoding="utf-8"))


def golden(data_dir: Path) -> dict[str, dict[str, Any]]:
    lines = (data_dir / "golden.jsonl").read_text(encoding="utf-8").splitlines()
    return {g["email_id"]: g for g in (json.loads(line) for line in lines if line.strip())}


def attachment_bytes(data_dir: Path, attachment: dict[str, Any]) -> bytes:
    return (data_dir / attachment["path"]).read_bytes()


def page_count(data: bytes) -> int:
    import pymupdf

    with pymupdf.open(stream=data, filetype="pdf") as doc:
        return doc.page_count
