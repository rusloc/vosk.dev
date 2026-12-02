"""Sender checks in code (SPEC triage.py): supplier match by domain and the lookalike-domain check."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


def edit_distance(a: str, b: str) -> int:
    """Levenshtein distance (insert, delete, substitute)."""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


@dataclass(frozen=True)
class SenderMatch:
    supplier: str | None
    verified: bool  # domain equals a known supplier domain
    lookalike: bool  # within edit distance 2 of a known domain, but not equal


def match_sender(address: str, suppliers: list[dict[str, Any]], max_distance: int = 2) -> SenderMatch:
    domain = address.rsplit("@", 1)[-1].strip().lower()
    for s in suppliers:
        if domain == s["domain"].lower():
            return SenderMatch(s["name"], True, False)
    best = min(suppliers, key=lambda s: edit_distance(domain, s["domain"].lower()))
    if edit_distance(domain, best["domain"].lower()) <= max_distance:
        return SenderMatch(best["name"], False, True)
    return SenderMatch(None, False, False)
