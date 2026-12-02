"""Tables out of Content Understanding markdown (HTML <table> or pipe tables), and price-list rows from them.

SPEC: price lists and letters go through prebuilt-layout, markdown only; tables are parsed in code.
"""

from __future__ import annotations

import re
from html.parser import HTMLParser

_SKU = re.compile(r"^[A-Z0-9]{2,}(?:-[A-Z0-9]+)+$")
_SKU_HEAD = re.compile(r"part\s*no|art\.?\s*-?\s*nr|sku|artikel(?!bez)|item\s*(no|code)|code", re.I)
_DESC_HEAD = re.compile(r"descr|bezeichnung|product|artikelbez", re.I)


class _HtmlTables(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tables: list[list[list[str]]] = []
        self._row: list[str] | None = None
        self._cell: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append(" ".join("".join(self._cell).split()))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if self.tables:
                self.tables[-1].append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def tables(markdown: str) -> list[list[list[str]]]:
    parser = _HtmlTables()
    parser.feed(markdown)
    found = [t for t in parser.tables if t]
    block: list[list[str]] = []
    for line in markdown.splitlines() + [""]:
        s = line.strip()
        if s.startswith("|"):
            cells = [c.strip() for c in s.strip("|").split("|")]
            if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                block.append(cells)
        elif block:
            found.append(block)
            block = []
    return found


def parse_amount(text: str | None) -> float | None:
    """'149.00', '38,90', '1,234.50', '1.234,50', 'EUR 12.00' -> float; empty or '-' -> None."""
    if text is None:
        return None
    s = re.sub(r"[^\d,.\-]", "", text)
    if not re.search(r"\d", s):
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        head, _, tail = s.rpartition(",")
        s = f"{head.replace(',', '')}.{tail}" if len(tail) != 3 else s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def _header(row: list[str]) -> dict[str, int] | None:
    cols: dict[str, int] = {}
    for i, cell in enumerate(row):
        if "2026" in cell and "p26" not in cols:
            cols["p26"] = i
        elif "2027" in cell and "p27" not in cols:
            cols["p27"] = i
        elif _DESC_HEAD.search(cell) and "desc" not in cols:
            cols["desc"] = i
        elif _SKU_HEAD.search(cell) and "sku" not in cols:
            cols["sku"] = i
    return cols if {"sku", "p26", "p27"} <= cols.keys() else None


def parse_price_rows(markdown: str) -> list[dict]:
    """Every row with a SKU under a header that names a SKU column and 2026 / 2027 price columns.

    A table on a later page without its own header reuses the last header seen (the header repeats per page in D13,
    but a page break can still split a table).
    """
    rows: list[dict] = []
    cols: dict[str, int] | None = None
    for table in tables(markdown):
        for row in table:
            head = _header(row)
            if head:
                cols = head
                continue
            if not cols or len(row) <= max(cols.values()):
                continue
            sku = row[cols["sku"]].strip()
            if not _SKU.match(sku):
                continue
            rows.append({
                "sku": sku,
                "description": row[cols["desc"]].strip() if "desc" in cols else None,
                "price_2026": parse_amount(row[cols["p26"]]),
                "price_2027": parse_amount(row[cols["p27"]]),
            })
    return rows
