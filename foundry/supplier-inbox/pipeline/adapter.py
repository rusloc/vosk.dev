"""The one place that maps Content Understanding's native fields to the contract names (SPEC 'Extracted document
fields'). Every header field becomes {value, confidence, page, region}; `source` strings like "D(1,x1,y1,...)" give the
page and the polygon.

prebuilt-invoice (GA schema 2025-11-01) has no IBAN field, so the IBAN is read from the markdown in code: confidence
None, page from the markdown span. An invoice number or PO read as bare digits takes the prefixed form the markdown
prints (restore_prefix; D10's PO "7695" -> "PO-7695", 12-04).
"""

from __future__ import annotations

import re
from typing import Any

from pipeline.tables import parse_price_rows

INVOICE_FIELDS = {  # contract name -> prebuilt-invoice field
    "number": "InvoiceId",
    "date": "InvoiceDate",
    "due_date": "DueDate",
    "po_number": "PONumber",
    "supplier_name": "VendorName",
    "subtotal": "SubtotalAmount",
    "tax": "TotalTaxAmount",
    "total": "TotalAmount",
}
_SOURCE = re.compile(r"D\((\d+),([^)]*)\)")
_IBAN_START = re.compile(r"^[A-Z]{2}\d{2}[A-Z0-9]{0,30}$")
_IBAN_BLOCK = re.compile(r"^[A-Z0-9]{1,4}$")


def parse_source(source: str | None) -> tuple[int | None, list[float] | None]:
    m = _SOURCE.search(source or "")
    if not m:
        return None, None
    region = [float(x) for x in m.group(2).split(",") if x.strip()]
    return int(m.group(1)), region or None


def value_of(field: dict[str, Any] | None) -> Any:
    if not field:
        return None
    kind = field.get("type")
    if kind == "object":
        obj = field.get("valueObject") or {}
        if "Amount" in obj:  # money: {Amount, CurrencyCode}
            return value_of(obj["Amount"])
        return {k: value_of(v) for k, v in obj.items()}
    if kind == "array":
        return [value_of(x) for x in field.get("valueArray") or []]
    key = {"string": "valueString", "date": "valueDate", "number": "valueNumber", "integer": "valueInteger",
           "boolean": "valueBoolean", "time": "valueTime", "json": "valueJson"}.get(kind or "")
    return field.get(key) if key else None


def _grounded(field: dict[str, Any]) -> dict[str, Any]:
    """The field itself, or for money objects its Amount sub-field, whichever carries confidence / source."""
    if field.get("confidence") is None and field.get("type") == "object":
        amount = (field.get("valueObject") or {}).get("Amount")
        if amount:
            return amount
    return field


def record(field: dict[str, Any] | None) -> dict[str, Any]:
    if not field:
        return {"value": None, "confidence": None, "page": None, "region": None}
    g = _grounded(field)
    page, region = parse_source(g.get("source"))
    return {"value": value_of(field), "confidence": g.get("confidence"), "page": page, "region": region}


def _page_at(content: dict[str, Any], offset: int) -> int | None:
    for page in content.get("pages") or []:
        for span in page.get("spans") or []:
            if span["offset"] <= offset < span["offset"] + span["length"]:
                return page.get("pageNumber")
    return None


def find_iban(content: dict[str, Any]) -> dict[str, Any] | None:
    markdown = content.get("markdown") or ""
    for m in re.finditer(r"IBAN(?:[\s:|]|<[^>]*>)*([^\n|<]*)", markdown):
        tokens = m.group(1).split()
        if not tokens or not _IBAN_START.match(tokens[0]):
            continue
        out = [tokens[0]]
        for t in tokens[1:]:
            if not _IBAN_BLOCK.match(t) or len(out[-1]) < 4:
                break
            out.append(t)
        return {"value": " ".join(out), "confidence": None, "page": _page_at(content, m.start(1)), "region": None}
    return None


def restore_prefix(field: dict[str, Any], markdown: str) -> dict[str, Any]:
    """An identifier read as bare digits ("7695") takes the prefixed form the document prints ("PO-7695"), when the
    markdown holds exactly one such token for those digits; otherwise the value is kept as read (reconcile then reports
    it as not a PO-format number). Generic: any `LETTERS-...-<digits>` token, not one document's prefix."""
    value = field.get("value")
    digits = str(value).strip() if isinstance(value, (str, int)) and not isinstance(value, bool) else ""
    if not digits.isdigit():
        return field
    found = set(re.findall(rf"(?<![\w-])((?:[A-Z][A-Z0-9]*-)+{re.escape(digits)})(?![\w-])", markdown))
    return {**field, "value": found.pop()} if len(found) == 1 else field


def _line_item(obj: dict[str, Any], names: dict[str, str]) -> dict[str, Any]:
    cells = {k: (obj.get(v) or {}) for k, v in names.items()}
    confidences = [c for c in (_grounded(f).get("confidence") for f in cells.values() if f) if c is not None]
    pages = [p for p in (parse_source(_grounded(f).get("source"))[0] for f in cells.values() if f) if p]
    item = {k: value_of(f) if f else None for k, f in cells.items()}
    item["sku"] = item["sku"].strip() if isinstance(item["sku"], str) else item["sku"]
    return {**item, "confidence": min(confidences) if confidences else None, "page": pages[0] if pages else None}


def _items(field: dict[str, Any] | None, names: dict[str, str]) -> list[dict[str, Any]]:
    out = []
    for entry in (field or {}).get("valueArray") or []:
        out.append(_line_item(entry.get("valueObject") or {}, names))
    return out


def normalize(doc_id: str, email_id: str, analyzer_id: str, content: dict[str, Any]) -> dict[str, Any]:
    native = content.get("fields") or {}
    markdown = content.get("markdown") or ""
    fields: dict[str, dict[str, Any]] = {}
    items: list[dict[str, Any]] = []
    if analyzer_id == "prebuilt-invoice":
        for name, native_name in INVOICE_FIELDS.items():
            if native_name in native:
                fields[name] = record(native[native_name])
        for name in ("number", "po_number"):  # D10: prebuilt-invoice returned PO "7695"; the page prints "PO-7695"
            if name in fields:
                fields[name] = restore_prefix(fields[name], markdown)
        if "total" not in fields and "AmountDue" in native:
            fields["total"] = record(native["AmountDue"])
        for money in ("TotalAmount", "SubtotalAmount", "AmountDue"):
            currency = ((native.get(money) or {}).get("valueObject") or {}).get("CurrencyCode")
            if currency:
                fields["currency"] = record(currency)
                break
        iban = find_iban(content)
        if iban:
            fields["iban"] = iban
        items = _items(native.get("LineItems"), {"sku": "ProductCode", "description": "Description", "qty": "Quantity",
                                                  "unit_price": "UnitPrice", "amount": "TotalAmount"})
    elif analyzer_id != "prebuilt-layout":  # custom analyzers use the contract names directly
        for name, field in native.items():
            if name != "line_items":
                fields[name] = record(field)
        items = _items(native.get("line_items"), {k: k for k in ("sku", "description", "qty", "unit_price", "amount")})
    rows = parse_price_rows(markdown) if analyzer_id == "prebuilt-layout" else []
    confidences = [f["confidence"] for f in fields.values() if f["confidence"] is not None]
    confidences += [i["confidence"] for i in items if i["confidence"] is not None]
    return {
        "id": doc_id,
        "email_id": email_id,
        "analyzer": analyzer_id,
        "fields": fields,
        "line_items": items,
        "rows": rows,
        "min_confidence": min(confidences) if confidences else None,
        "markdown": markdown,
    }
