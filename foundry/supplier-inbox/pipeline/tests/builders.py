"""Build model answers and Content Understanding results from golden.jsonl, in the documented native shapes
(Responses `output_text`; CU 2025-11-01 `contents[0]` with typed fields, `source` "D(page,...)", markdown, pages).
A fake fed with these is a perfect model: the tests then check that our code, not the model, gets the rest right."""

from __future__ import annotations

from typing import Any

REF_KEYS = ["invoice", "po", "quote", "credit_note", "contract", "consignment"]
SRC = "D({page},1.0,1.0,3.0,1.0,3.0,1.2,1.0,1.2)"


def model_answer(golden_triage: dict[str, Any]) -> dict[str, Any]:
    flags = set(golden_triage["risk_flags"])
    return {
        "type": golden_triage["type"],
        "intent": golden_triage["intent"],
        "urgency": golden_triage["urgency"],
        "language": golden_triage["language"],
        "references": {k: golden_triage["references"].get(k) for k in REF_KEYS},
        "bank_detail_change": "bank_detail_change" in flags,
        "embedded_instruction": "embedded_instruction" in flags,
    }


def _typed(value: Any, page: int = 1, conf: float = 0.97) -> dict[str, Any]:
    if isinstance(value, bool):
        kind, key = "boolean", "valueBoolean"
    elif isinstance(value, (int, float)):
        kind, key = "number", "valueNumber"
    elif isinstance(value, str) and len(value) == 10 and value[4] == "-" and value[7] == "-":
        kind, key = "date", "valueDate"
    else:
        kind, key = "string", "valueString"
    return {"type": kind, key: value, "confidence": conf, "source": SRC.format(page=page)}


def _money(value: float, currency: str = "EUR") -> dict[str, Any]:
    return {"type": "object", "valueObject": {"Amount": _typed(float(value)), "CurrencyCode": {"type": "string", "valueString": currency}}}


def _content(markdown: str, fields: dict[str, Any], pages: int = 1) -> dict[str, Any]:
    step = max(len(markdown) // pages, 1)
    return {
        "kind": "document", "markdown": markdown, "fields": fields, "startPageNumber": 1, "endPageNumber": pages,
        "pages": [{"pageNumber": i + 1, "spans": [{"offset": i * step, "length": step if i < pages - 1 else len(markdown) - i * step}]}
                  for i in range(pages)],
    }


def invoice_content(doc: dict[str, Any]) -> dict[str, Any]:
    f = doc["fields"]
    native: dict[str, Any] = {}
    for contract, name in (("number", "InvoiceId"), ("date", "InvoiceDate"), ("due_date", "DueDate"),
                           ("po_number", "PONumber"), ("supplier_name", "VendorName")):
        if contract in f:
            native[name] = _typed(f[contract])
    for contract, name in (("subtotal", "SubtotalAmount"), ("tax", "TotalTaxAmount"), ("total", "TotalAmount")):
        if contract in f:
            native[name] = _money(f[contract], f.get("currency", "EUR"))
    native["LineItems"] = {"type": "array", "valueArray": [
        {"type": "object", "valueObject": {"ProductCode": _typed(i["sku"]), "Description": _typed(i["description"]),
                                           "Quantity": _typed(float(i["qty"])), "UnitPrice": _money(i["unit_price"]),
                                           "TotalAmount": _money(i["amount"])}}
        for i in doc.get("line_items", [])]}
    md = f"# INVOICE\n\n{f.get('supplier_name', '')}\n\n"
    if f.get("iban"):
        md += f"<table><tr><td>IBAN</td><td>{f['iban']}</td></tr><tr><td>BIC</td><td>XXXXIE00</td></tr></table>\n"
    md += " ".join(doc.get("must_contain", []))
    return _content(md, native)


def custom_content(doc: dict[str, Any]) -> dict[str, Any]:
    native = {k: _typed(v) for k, v in doc["fields"].items()}
    if doc.get("line_items") is not None:
        native["line_items"] = {"type": "array", "valueArray": [
            {"type": "object", "valueObject": {k: _typed(float(v) if k in ("qty", "unit_price", "amount") else v)
                                               for k, v in i.items()}}
            for i in doc["line_items"]]}
    return _content("# " + doc["fields"].get("number", ""), native)


def layout_content(doc: dict[str, Any], german: bool = False, per_page: int = 11) -> dict[str, Any]:
    rows = doc.get("rows") or []
    head = ("<tr><th>Art.-Nr.</th><th>Bezeichnung</th><th>Preis 2026 (EUR)</th><th>Preis 2027 (EUR)</th></tr>" if german
            else "<tr><th>Part no.</th><th>Description</th><th>Price 2026 (EUR)</th><th>Price 2027 (EUR)</th></tr>")

    def num(x: float) -> str:
        s = f"{x:,.2f}"
        return s.replace(",", "X").replace(".", ",").replace("X", ".") if german else s

    parts = [f"# {doc['fields'].get('number', '')}"]
    for start in range(0, len(rows), per_page):
        body = "".join(f"<tr><td>{r['sku']}</td><td>{r['description']}</td><td>{num(r['price_2026'])}</td>"
                       f"<td>{num(r['price_2027'])}</td></tr>" for r in rows[start:start + per_page])
        parts.append(f"<!-- PageBreak -->\n<table>{head}{body}</table>")
    parts.append(" ".join(doc.get("must_contain", [])))
    return _content("\n\n".join(parts), {}, pages=max(1, -(-len(rows) // per_page)))
