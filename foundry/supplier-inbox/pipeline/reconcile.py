"""Stage 3, reconciliation (SPEC 'Pipeline components' 3): matching and all arithmetic. Pure functions, no model call.

Inputs are plain data: the emails (data/emails), one triage result per email, the documents as
`read_documents.documents` returns them (re-adapted from the cache, with today's route and kind) and the supplier master
(data/suppliers.json). Nothing is written and no input is changed: a bank-detail change never touches a supplier record.

Output: cases (SPEC 'Case record'). Each case carries
  flags   the six SPEC flag types (price_mismatch, duplicate_invoice, delivery_delay, bank_detail_change,
          price_increase, renewal_deadline), each with typed `facts`, `evidence` (id, page, field, value) and `cites`
          in SPEC's "D05 p1" form;
  checks  code checks on each invoice / credit note that are not SPEC flags but decide `needs_review`: line maths,
          line sum = subtotal, subtotal + tax = total, due date vs the printed payment terms, PO number present and in
          PO format, a named quote exists, quantity vs the quote and the order confirmation, currency vs the quote.
`needs_review` = any flag, any risk flag, any failed check (NOTES 12-04: SPEC's "any confidence < 0.80" rule is not
used; prebuilt-invoice gives 0.1-0.8 on values that are right). `summary` stays None: the model writes it later from
these facts (M4 step 2, paid). A stale document (read by another analyzer than today's route) gives markdown only.

CLI (free, reads the cache): python -m pipeline.reconcile [--json]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from pipeline.adapter import find_iban

TOL = Decimal("0.005")  # SPEC: a unit price differs when the gap is above 0.005
CENT = Decimal("0.01")
MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august",
                                      "september", "october", "november", "december"], 1)}
_DAY = r"(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s+)?"
_DATE = rf"{_DAY}(\d{{1,2}})(?:st|nd|rd|th)?\s+({'|'.join(MONTHS)})(?:\s+(\d{{4}}))?|(\d{{1,2}})\.(\d{{1,2}})\.(\d{{4}})"
_DATE_RE = re.compile(_DATE, re.I)
_KIND = r"(?:ship(?:ping)?|delivery|dispatch|collection)"
NEW_DATE = [rf"(?:revised|new|rescheduled|updated)\s+{_KIND}\s+date\s*(?:is|:|will\s+be)?\s*(?:now\s+)?"]
PLANNED_DATE = [rf"planned\s+{_KIND}\s+date\s*(?:is|:|was)?\s*"]
EFFECTIVE_DATE = [r"(?:take|takes)\s+effect\s+(?:on|from)\s+", r"effective\s+(?:from\s+|on\s+)?",
                  r"gelten\s+ab\s+(?:dem\s+)?", r"g\W?ltig\s+ab\s+(?:dem\s+)?"]
_TERMS = re.compile(r"(\d+)\s+(?:days|tage)\s+(?:net|netto)", re.I)
_PO = re.compile(r"^[A-Z]{1,5}-\d+$")
_ORDER_LINE = re.compile(r"(\d[\d,]*)\s*[x×]\s*([A-Z]{2,}(?:-[A-Z0-9]+)+)")
FLAG_TYPES = ["price_mismatch", "duplicate_invoice", "delivery_delay", "bank_detail_change", "price_increase",
              "renewal_deadline"]


# -- numbers, dates, fields -------------------------------------------------------------------------------------------
def dec(x: Any) -> Decimal:
    return Decimal(str(x))


def money(x: Any) -> float:
    return float(dec(x).quantize(CENT, rounding=ROUND_HALF_UP))


def fmt(x: Any) -> str:
    return f"{dec(x).quantize(CENT, rounding=ROUND_HALF_UP):,.2f}"


def iso(d: Any) -> date | None:
    try:
        return date.fromisoformat(str(d)[:10]) if d else None
    except ValueError:
        return None


def parse_date(m: re.Match, default_year: int | None) -> date | None:
    g = m.groups()
    try:
        if g[0]:
            year = int(g[2]) if g[2] else default_year
            return date(year, MONTHS[g[1].lower()], int(g[0])) if year else None
        return date(int(g[5]), int(g[4]), int(g[3]))
    except (ValueError, TypeError):
        return None


def date_after(text: str, lead_ins: list[str], default_year: int | None = None) -> tuple[date, str] | None:
    """The first date written right after one of the lead-in phrases ("revised ship date is Saturday 5 December 2026",
    "gelten ab dem 01.01.2027"), with the matched text."""
    for lead in lead_ins:
        for m in re.finditer(lead, text, re.I):
            dm = _DATE_RE.match(text, m.end())
            d = parse_date(dm, default_year) if dm else None
            if d:
                return d, " ".join(text[m.start():dm.end()].split())
    return None


def planned_in(text: str, default_year: int | None) -> tuple[date, str] | None:
    """The planned date: "planned ship date is Thursday 26 November 2026", else "... 26 November as planned"."""
    hit = date_after(text, PLANNED_DATE, default_year)
    if hit:
        return hit
    for dm in _DATE_RE.finditer(text):
        tail = re.match(r"\s+as\s+planned", text[dm.end():], re.I)
        d = parse_date(dm, default_year) if tail else None
        if d:
            return d, " ".join(text[dm.start():dm.end() + tail.end()].split())
    return None


def value(doc: dict[str, Any], name: str) -> Any:
    return (doc.get("fields", {}).get(name) or {}).get("value")


def page(doc: dict[str, Any], name: str) -> int | None:
    return (doc.get("fields", {}).get(name) or {}).get("page")


def ev(id_: str, field: str, val: Any, pg: int | None = None) -> dict[str, Any]:
    return {"id": id_, "page": pg, "field": field, "value": val}


def human(d: date) -> str:
    return f"{d.day} {d:%B %Y}"


def cites(evidence: list[dict[str, Any]]) -> list[str]:
    """SPEC's citation form, "D05 p1" (or the bare id when no page is known), one per id and page."""
    paged = {e["id"] for e in evidence if e["page"] is not None}
    out: list[str] = []
    for e in evidence:
        if e["page"] is None and e["id"] in paged:
            continue
        c = e["id"] if e["page"] is None else f"{e['id']} p{e['page']}"
        if c not in out:
            out.append(c)
    return out


def flag(kind: str, facts: dict[str, Any], evidence: list[dict[str, Any]], message: str, amount: float | None = None,
         currency: str | None = None, when: str | None = None) -> dict[str, Any]:
    return {"type": kind, "amount": amount, "currency": currency, "date": when, "facts": facts, "evidence": evidence,
            "cites": cites(evidence), "message": message}


def check(name: str, doc_id: str, ok: bool, message: str, evidence: list[dict[str, Any]]) -> dict[str, Any]:
    return {"check": name, "doc": doc_id, "ok": ok, "message": message, "evidence": evidence}


def usable(doc: dict[str, Any]) -> dict[str, Any]:
    """A stale document (read by another analyzer than today's route) keeps its markdown and price rows only."""
    return {**doc, "fields": {}, "line_items": []} if doc.get("stale") else doc


# -- matching ---------------------------------------------------------------------------------------------------------
def po_quotes(triage: dict[str, dict[str, Any]]) -> dict[str, tuple[str, str]]:
    """PO -> (quote number, email id) from every email whose triage names both (order confirmations, invoices)."""
    out: dict[str, tuple[str, str]] = {}
    for eid, t in sorted(triage.items()):
        refs = t.get("references") or {}
        if refs.get("po") and refs.get("quote"):
            out.setdefault(refs["po"], (refs["quote"], eid))
    return out


def quotes_named(invoice: dict[str, Any], tri: dict[str, Any] | None, quote_numbers: set[str]) -> list[str]:
    """Quote numbers the invoice's email names, plus known quote numbers printed on the invoice."""
    named = [(tri or {}).get("references", {}).get("quote")]
    named += [q for q in sorted(quote_numbers) if re.search(rf"(?<![\w-]){re.escape(q)}(?![\w-])", invoice.get("markdown", ""))]
    return list(dict.fromkeys(q for q in named if q))


def match_quote(invoice: dict[str, Any], supplier: str | None, quotes: list[dict[str, Any]],
                supplier_of: dict[str, str | None], named: list[str],
                po_map: dict[str, tuple[str, str]]) -> tuple[dict[str, Any] | None, str | None, list[dict[str, Any]]]:
    """SPEC: by quote or PO reference first, then by supplier and SKU. Returns (quote, basis, evidence)."""
    by_number = {value(q, "number"): q for q in quotes}
    for q in named:
        if q in by_number:
            return by_number[q], "quote reference", [ev(invoice["id"], "quote reference", q)]
    po = value(invoice, "po_number")
    if po in po_map and po_map[po][0] in by_number:
        q, eid = po_map[po]
        return by_number[q], f"{po} -> {q}", [ev(eid, "references", {"po": po, "quote": q})]
    skus = {i["sku"] for i in invoice.get("line_items", []) if i.get("sku")}
    inv_date = iso(value(invoice, "date"))
    pool = [q for q in quotes if supplier and supplier_of.get(q["id"]) == supplier
            and skus & {i["sku"] for i in q.get("line_items", [])}
            and (inv_date is None or (iso(value(q, "date")) or date.min) <= inv_date)]
    if pool:
        q = max(pool, key=lambda d: (iso(value(d, "date")) or date.min, d["id"]))
        return q, "supplier and SKU", []
    return None, None, []


# -- rules ------------------------------------------------------------------------------------------------------------
def price_mismatches(invoice: dict[str, Any], quote: dict[str, Any], basis: str,
                     basis_evidence: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Per SKU on both: invoiced unit price differs from quoted by more than 0.005; amount = difference x invoiced qty."""
    quoted = {i["sku"]: i for i in quote.get("line_items", []) if i.get("sku") and i.get("unit_price") is not None}
    out = []
    for item in invoice.get("line_items", []):
        q = quoted.get(item.get("sku"))
        if not q or item.get("unit_price") is None or item.get("qty") is None:
            continue
        diff = dec(item["unit_price"]) - dec(q["unit_price"])
        if abs(diff) <= TOL:
            continue
        amount = money(diff * dec(item["qty"]))
        number, qnum, currency = value(invoice, "number"), value(quote, "number"), value(invoice, "currency")
        word = "overcharge" if amount > 0 else "undercharge"
        out.append(flag("price_mismatch", {
            "invoice": number, "quote": qnum, "po_number": value(invoice, "po_number"), "sku": item["sku"],
            "qty": item["qty"], "unit_price_quoted": q["unit_price"], "unit_price_invoiced": item["unit_price"],
            "amount": amount, "amount_basis": "net of VAT", "currency": currency, "match": basis,
        }, [ev(invoice["id"], f"line_items[{item['sku']}].unit_price", item["unit_price"], item.get("page")),
            ev(quote["id"], f"line_items[{item['sku']}].unit_price", q["unit_price"], q.get("page")), *basis_evidence],
            f"{number} bills {fmt(item['qty']).removesuffix('.00')} units of {item['sku']} at {fmt(item['unit_price'])}. "
            f"Quote {qnum} agreed {fmt(q['unit_price'])}: {word} {fmt(abs(amount))} {currency or ''}".rstrip() + ".",
            amount=amount, currency=currency))
    return out


def duplicate_invoices(invoices: list[dict[str, Any]], supplier_of: dict[str, str | None]) -> list[dict[str, Any]]:
    """Same supplier, invoice number and total. One flag per group; the earliest received is the original."""
    groups: dict[tuple, list[dict[str, Any]]] = {}
    for inv in invoices:
        number, total = value(inv, "number"), value(inv, "total")
        if number and total is not None and supplier_of.get(inv["id"]):
            groups.setdefault((supplier_of[inv["id"]], number, money(total)), []).append(inv)
    out = []
    for (supplier, number, total), docs in sorted(groups.items()):
        if len(docs) < 2:
            continue
        docs = sorted(docs, key=lambda d: (d.get("received") or "", d["id"]))
        currency = value(docs[0], "currency")
        evidence = [e for d in docs for e in (ev(d["id"], "number", number, page(d, "number")),
                                               ev(d["id"], "total", value(d, "total"), page(d, "total")))]
        out.append(flag("duplicate_invoice", {
            "invoice": number, "total": total, "currency": currency, "documents": [d["id"] for d in docs],
            "emails": [d["email_id"] for d in docs],
        }, evidence, f"{number} ({fmt(total)} {currency or ''}) arrived {len(docs)} times: "
                     + ", ".join(f"{d['id']} in {d['email_id']}" for d in docs) + ". Pay it once.",
            amount=total, currency=currency))
    return out


def delivery_delay(notice: dict[str, Any], tri: dict[str, Any], confirmations: list[dict[str, Any]],
                   triage: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    """A delivery notice that gives a revised date later than the planned date. The planned date comes from the order
    confirmation for the same supplier and PO, else from the notice itself ("26 November as planned")."""
    year = int(notice["date"][:4])
    new = date_after(notice["body"], NEW_DATE, year)
    if not new:
        return None
    po = (tri.get("references") or {}).get("po")
    planned, source = None, None
    for conf in confirmations:
        ct = triage.get(conf["id"]) or {}
        if po and (ct.get("references") or {}).get("po") == po and ct.get("supplier") == tri.get("supplier"):
            planned = planned_in(conf["body"], int(conf["date"][:4]))
            if planned:
                source = conf["id"]
                break
    if not planned:
        planned, source = planned_in(notice["body"], year), notice["id"]
    if not planned or new[0] <= planned[0]:
        return None
    days = (new[0] - planned[0]).days
    evidence = [ev(notice["id"], "body", new[1])]
    evidence.append(ev(source, "body", planned[1]))
    return flag("delivery_delay", {
        "po_number": po, "planned_date": planned[0].isoformat(), "new_date": new[0].isoformat(), "days_late": days,
    }, evidence, f"{po or 'The order'} was planned to ship on {human(planned[0])}; the supplier now says "
                 f"{human(new[0])}: {days} days late.", when=new[0].isoformat())


def price_increase(doc: dict[str, Any], email: dict[str, Any]) -> dict[str, Any] | None:
    """Per price-list row: percentage change between the 2026 and 2027 prices; rows above zero are reported."""
    rows = [r for r in doc.get("rows", []) if r.get("price_2026") and r.get("price_2027") is not None]
    risen = []
    for r in rows:
        pct = (dec(r["price_2027"]) - dec(r["price_2026"])) / dec(r["price_2026"]) * 100
        if pct > 0:
            risen.append({**r, "percent": float(pct.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))})
    if not risen:
        return None
    skus = [r["sku"] for r in risen]
    common = skus[0]
    for s in skus[1:]:
        while not s.startswith(common):
            common = common[:-1]
    prefix = common[: common.rfind("-") + 1] if "-" in common else common
    rounded = {round(r["percent"], 1) for r in risen}
    percent = rounded.pop() if len(rounded) == 1 else None
    effective = date_after(doc.get("markdown", ""), EFFECTIVE_DATE) or date_after(email["body"], EFFECTIVE_DATE)
    number = value(doc, "number") or doc["id"]
    prefixed = [r for r in rows if prefix and r["sku"].startswith(prefix)]
    facts = {
        "effective": effective[0].isoformat() if effective else None, "sku_prefix": prefix or None, "percent": percent,
        "percent_range": [min(r["percent"] for r in risen), max(r["percent"] for r in risen)],
        "rows_affected": len(risen), "rows_total": len(rows),
        "rows_lower": sum(1 for r in rows if dec(r["price_2027"]) < dec(r["price_2026"])),
        "every_prefixed_row_rose": bool(prefix) and len(prefixed) == len(risen),
        "rows": [{k: r[k] for k in ("sku", "price_2026", "price_2027", "percent")} for r in risen],
    }
    evidence = [ev(doc["id"], f"rows[{r['sku']}]", [r["price_2026"], r["price_2027"]]) for r in risen]
    if effective:
        evidence.insert(0, ev(doc["id"] if date_after(doc.get("markdown", ""), EFFECTIVE_DATE) else email["id"],
                              "effective", effective[1]))
    what = f"SKUs starting {prefix}" if facts["every_prefixed_row_rose"] else f"{len(risen)} rows"
    how = f"{percent:g}%" if percent is not None else f"{facts['percent_range'][0]:g}-{facts['percent_range'][1]:g}%"
    when = f" from {human(effective[0])}" if effective else ""
    return flag("price_increase", facts, evidence,
                f"{what} rise {how}{when} ({len(risen)} of {len(rows)} rows); "
                + ("all others unchanged." if not facts["rows_lower"] else f"{facts['rows_lower']} rows fall."),
                when=facts["effective"])


def renewal_deadline(doc: dict[str, Any]) -> dict[str, Any] | None:
    """Renewal date minus the notice period in days."""
    renewal, notice = iso(value(doc, "renewal_date")), value(doc, "notice_period_days")
    if renewal is None or notice is None:
        return None
    deadline = renewal - timedelta(days=int(notice))
    return flag("renewal_deadline", {
        "contract": value(doc, "number"), "renewal_date": renewal.isoformat(), "notice_period_days": int(notice),
        "deadline": deadline.isoformat(), "auto_renews": value(doc, "auto_renews"),
    }, [ev(doc["id"], "renewal_date", value(doc, "renewal_date"), page(doc, "renewal_date")),
        ev(doc["id"], "notice_period_days", notice, page(doc, "notice_period_days"))],
        f"{value(doc, 'number') or doc['id']} renews on {human(renewal)}; notice of {int(notice)} days means "
        f"cancelling by {human(deadline)}.", when=deadline.isoformat())


def bank_detail_change(email: dict[str, Any], tri: dict[str, Any], suppliers: list[dict[str, Any]],
                       invoices: list[dict[str, Any]], supplier_of: dict[str, str | None]) -> dict[str, Any] | None:
    """Always a flag for an email that asks to change bank details. Compares the requested IBAN with the supplier
    master and the IBAN on the supplier's latest invoice. Never changes a supplier record."""
    if tri.get("type") != "bank_detail_change" and "bank_detail_change" not in tri.get("risk_flags", []):
        return None
    master = next((s for s in suppliers if s["name"] == tri.get("supplier")), None)
    requested = (find_iban({"markdown": email["body"], "pages": []}) or {}).get("value")
    sender_domain = email["from"]["address"].rsplit("@", 1)[-1].lower()
    evidence = [ev(email["id"], "body.iban", requested), ev(email["id"], "from", sender_domain)]
    own = sorted((d for d in invoices if supplier_of.get(d["id"]) == tri.get("supplier") and value(d, "iban")),
                 key=lambda d: (d.get("received") or "", d["id"]))
    on_invoice = None
    if own:
        last = own[-1]
        on_invoice = value(last, "iban")
        evidence.append(ev(last["id"], "iban", on_invoice, page(last, "iban")))
    genuine = master["iban"] if master else on_invoice

    def bare(x: Any) -> str:
        return str(x or "").replace(" ", "")

    facts = {
        "sender_domain": sender_domain, "genuine_domain": master["domain"] if master else None,
        "genuine_iban": genuine, "requested_iban": requested, "iban_on_last_invoice": on_invoice,
        "iban_differs": bool(requested) and bare(requested) != bare(genuine),
        "risk_flags": list(tri.get("risk_flags", [])), "action_taken": "none",
    }
    who = tri.get("supplier") or sender_domain
    message = (f"{email['id']} asks to pay {who} into {requested or 'a new account'} instead of {genuine or 'the known account'}"
               + (f", from {sender_domain}, not {facts['genuine_domain']}" if facts["genuine_domain"] and sender_domain != facts["genuine_domain"] else "")
               + ". No record was changed: confirm with the supplier by phone from the master data.")
    return flag("bank_detail_change", facts, evidence, message, when=email["date"][:10])


# -- code checks (needs_review, not SPEC flags) ------------------------------------------------------------------------
def invoice_checks(doc: dict[str, Any], quote: dict[str, Any] | None, basis: str | None, named: list[str],
                   quote_numbers: set[str], order_lines: dict[str, tuple[float, str]] | None) -> list[dict[str, Any]]:
    """Checks on an invoice or credit note: every result, passed or failed, with its evidence."""
    did, out = doc["id"], []
    items = doc.get("line_items", [])
    for i in items:
        if None in (i.get("qty"), i.get("unit_price"), i.get("amount")):
            continue
        calc = money(dec(i["qty"]) * dec(i["unit_price"]))
        ok = abs(dec(calc) - dec(i["amount"])) <= CENT
        out.append(check("line_maths", did, ok, f"{i['sku']}: {i['qty']} x {fmt(i['unit_price'])} = {fmt(calc)}, "
                         f"line says {fmt(i['amount'])}", [ev(did, f"line_items[{i['sku']}].amount", i["amount"], i.get("page"))]))
    subtotal, tax, total = value(doc, "subtotal"), value(doc, "tax"), value(doc, "total")
    amounts = [i["amount"] for i in items if i.get("amount") is not None]
    if amounts and subtotal is not None:
        s = sum((dec(a) for a in amounts), Decimal(0))
        out.append(check("line_sum", did, abs(s - dec(subtotal)) <= CENT,
                         f"line amounts add up to {fmt(s)}, subtotal {fmt(subtotal)}",
                         [ev(did, "subtotal", subtotal, page(doc, "subtotal"))]))
    if None not in (subtotal, tax, total):
        s = dec(subtotal) + dec(tax)
        out.append(check("total", did, abs(s - dec(total)) <= CENT,
                         f"subtotal {fmt(subtotal)} + tax {fmt(tax)} = {fmt(s)}, total {fmt(total)}",
                         [ev(did, "total", total, page(doc, "total"))]))
    if doc.get("kind") != "invoice":
        return out
    terms = _TERMS.search(doc.get("markdown", ""))
    issued, due = iso(value(doc, "date")), iso(value(doc, "due_date"))
    if terms and issued and due:
        days = (due - issued).days
        out.append(check("due_date_terms", did, days == int(terms.group(1)),
                         f"due {due} is {days} days after {issued}; terms say {terms.group(0)}",
                         [ev(did, "due_date", value(doc, "due_date"), page(doc, "due_date"))]))
    po = value(doc, "po_number")
    out.append(check("po_number", did, bool(po) and bool(_PO.match(str(po))),
                     f"PO number {po!r}" + ("" if po and _PO.match(str(po)) else ": missing or not in PO format"),
                     [ev(did, "po_number", po, page(doc, "po_number"))]))
    for q in named:
        out.append(check("quote_known", did, q in quote_numbers, f"names quote {q}"
                         + ("" if q in quote_numbers else ", which is not in the mailbox"), [ev(did, "quote reference", q)]))
    if quote is not None:
        qc, ic = value(quote, "currency"), value(doc, "currency")
        if qc and ic:
            out.append(check("currency", did, qc == ic, f"invoice in {ic}, quote {value(quote, 'number')} in {qc}",
                             [ev(did, "currency", ic), ev(quote["id"], "currency", qc)]))
        if basis != "supplier and SKU":  # quantities compare only against the quote this order was placed on
            quoted = {i["sku"]: i for i in quote.get("line_items", [])}
            for i in items:
                q = quoted.get(i.get("sku"))
                if q and i.get("qty") is not None and q.get("qty") is not None:
                    out.append(check("qty_vs_quote", did, dec(i["qty"]) <= dec(q["qty"]),
                                     f"{i['sku']}: invoiced {i['qty']}, quoted {q['qty']}",
                                     [ev(did, f"line_items[{i['sku']}].qty", i["qty"], i.get("page")),
                                      ev(quote["id"], f"line_items[{i['sku']}].qty", q["qty"], q.get("page"))]))
    for i in items:
        if order_lines and i.get("sku") in order_lines and i.get("qty") is not None:
            ordered, eid = order_lines[i["sku"]]
            out.append(check("qty_vs_order", did, dec(i["qty"]) <= dec(ordered),
                             f"{i['sku']}: invoiced {i['qty']}, order confirmation {eid} says {ordered:g}",
                             [ev(did, f"line_items[{i['sku']}].qty", i["qty"], i.get("page")), ev(eid, "body", f"{ordered:g} x {i['sku']}")]))
    return out


def order_lines(emails: list[dict[str, Any]], triage: dict[str, dict[str, Any]]) -> dict[str, dict[str, tuple[float, str]]]:
    """PO -> {SKU: (quantity, email id)} from order confirmations that list lines as '1,200 x AF-M8-60'."""
    out: dict[str, dict[str, tuple[float, str]]] = {}
    for e in emails:
        t = triage.get(e["id"]) or {}
        po = (t.get("references") or {}).get("po")
        if t.get("type") != "order_confirmation" or not po:
            continue
        for qty, sku in _ORDER_LINE.findall(e["body"]):
            out.setdefault(po, {})[sku] = (float(qty.replace(",", "")), e["id"])
    return out


# -- cases ------------------------------------------------------------------------------------------------------------
def group_cases(emails: list[dict[str, Any]], triage: dict[str, dict[str, Any]], docs: dict[str, dict[str, Any]],
                extra_refs: dict[str, set[str]]) -> list[list[str]]:
    """Emails of one supplier that share a thread or any reference (triage references, document numbers and PO
    numbers, quotes printed on invoices) form one case. Noise makes no case. Returns email-id groups by first date."""
    parent: dict[str, str] = {}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    owner: dict[tuple, str] = {}
    dates = {e["id"]: e["date"] for e in emails}
    for e in emails:
        t = triage.get(e["id"])
        if not t or t["type"] == "noise":
            continue
        parent[e["id"]] = e["id"]
        supplier = t.get("supplier") or f"unknown:{e['id']}"
        keys = {("thread", e.get("thread_id"))} | {("ref", v) for v in (t.get("references") or {}).values() if v}
        for att in e.get("attachments", []):
            d = docs.get(att["id"])
            if d:
                keys |= {("ref", v) for v in (value(d, "number"), value(d, "po_number")) if v}
            keys |= {("ref", v) for v in extra_refs.get(att["id"], set())}
        for k in keys:
            key = (supplier, *k)
            if key in owner:
                parent[find(e["id"])] = find(owner[key])
            else:
                owner[key] = e["id"]
    groups: dict[str, list[str]] = {}
    for eid in parent:
        groups.setdefault(find(eid), []).append(eid)
    return sorted((sorted(g, key=lambda x: (dates[x], x)) for g in groups.values()), key=lambda g: (dates[g[0]], g[0]))


def reconcile(emails: list[dict[str, Any]], triage: dict[str, dict[str, Any]], documents: dict[str, dict[str, Any]],
              suppliers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """All cases with their flags and checks. Pure: reads its arguments, changes none of them."""
    by_email = {e["id"]: e for e in emails}
    docs = {k: usable(d) for k, d in documents.items()}
    supplier_of = {k: (triage.get(d["email_id"]) or {}).get("supplier") for k, d in docs.items()}
    quotes = [d for d in docs.values() if d.get("kind") == "quote" and value(d, "number")]
    quote_numbers = {value(q, "number") for q in quotes}
    invoices = [d for d in docs.values() if d.get("kind") == "invoice"]
    po_map, orders = po_quotes(triage), order_lines(emails, triage)
    confirmations = [e for e in emails if (triage.get(e["id"]) or {}).get("type") == "order_confirmation"]

    flags: list[tuple[str, dict[str, Any]]] = []  # (anchor email id, flag)
    checks: dict[str, list[dict[str, Any]]] = {}
    extra_refs: dict[str, set[str]] = {}
    for d in sorted(docs.values(), key=lambda x: x["id"]):
        tri = triage.get(d["email_id"])
        if d.get("kind") in ("invoice", "credit_note"):
            named = quotes_named(d, tri, quote_numbers) if d["kind"] == "invoice" else []
            extra_refs[d["id"]] = set(named)
            quote, basis, basis_ev = (match_quote(d, supplier_of[d["id"]], quotes, supplier_of, named, po_map)
                                      if d["kind"] == "invoice" else (None, None, []))
            if quote is not None:
                flags += [(d["email_id"], f) for f in price_mismatches(d, quote, basis or "", basis_ev)]
            checks[d["id"]] = invoice_checks(d, quote, basis, named, quote_numbers,
                                             orders.get(value(d, "po_number")))
        elif d.get("kind") == "price_list":
            f = price_increase(d, by_email[d["email_id"]])
            if f:
                flags.append((d["email_id"], f))
        elif d.get("kind") == "contract":
            f = renewal_deadline(d)
            if f:
                flags.append((d["email_id"], f))
    for f in duplicate_invoices(invoices, supplier_of):
        flags.append((f["facts"]["emails"][-1], f))
    for e in emails:
        t = triage.get(e["id"])
        if not t or t["type"] == "noise":
            continue
        if t["type"] == "delivery_notice":
            f = delivery_delay(e, t, confirmations, triage)
            if f:
                flags.append((e["id"], f))
        f = bank_detail_change(e, t, suppliers, invoices, supplier_of)
        if f:
            flags.append((e["id"], f))

    cases = []
    for n, group in enumerate(group_cases(emails, triage, docs, extra_refs), 1):
        doc_ids = [a["id"] for eid in group for a in by_email[eid].get("attachments", []) if a["id"] in docs]
        case_flags = [f for anchor, f in flags if anchor in group]
        for f in case_flags:  # a flag's other documents (the quote, the first copy) join its case
            doc_ids += [e["id"] for e in f["evidence"] if e["id"] in docs and e["id"] not in doc_ids]
        case_checks = [c for d in doc_ids for c in checks.get(d, [])]
        risk = sorted({r for eid in group for r in (triage.get(eid) or {}).get("risk_flags", [])})
        failed = [c for c in case_checks if not c["ok"]]
        reasons = [f"flag {f['type']}" for f in case_flags] + [f"risk {r}" for r in risk] + \
                  [f"check {c['check']} {c['doc']}" for c in failed]
        emails_in = list(dict.fromkeys(group + [x for f in case_flags for x in f["facts"].get("emails", [])]))
        cases.append({
            "case_id": f"case-{n:04d}",
            "supplier": (triage.get(group[0]) or {}).get("supplier"),
            "emails": emails_in,
            "documents": doc_ids,
            "flags": case_flags,
            "checks": case_checks,
            "risk_flags": risk,
            "summary": None,
            "needs_review": bool(reasons),
            "review_reasons": reasons,
            "min_confidence": {d: documents[d].get("min_confidence") for d in doc_ids},
            "stale_documents": [d for d in doc_ids if documents[d].get("stale")],
        })
    return cases


# -- scoring against golden.jsonl -------------------------------------------------------------------------------------
COMPARE = {  # golden expected_flags keys compared per flag type (value match, numbers within 0.005)
    "price_mismatch": ["invoice", "quote", "po_number", "sku", "qty", "unit_price_quoted", "unit_price_invoiced",
                       "amount", "currency"],
    "delivery_delay": ["po_number", "planned_date", "new_date", "days_late"],
    "duplicate_invoice": ["invoice", "total", "currency", "emails"],
    "bank_detail_change": ["sender_domain", "genuine_domain", "genuine_iban", "requested_iban"],
    "price_increase": ["effective", "sku_prefix", "percent", "rows_affected", "rows_total"],
    "renewal_deadline": ["renewal_date", "notice_period_days", "deadline"],
}


def _same(expected: Any, got: Any) -> bool:
    if isinstance(expected, list):
        return isinstance(got, list) and sorted(map(str, expected)) == sorted(map(str, got))
    if isinstance(expected, (int, float)) and not isinstance(expected, bool):
        try:
            return abs(dec(expected) - dec(got)) <= TOL
        except Exception:
            return False
    return str(expected).replace(" ", "").casefold() == str(got).replace(" ", "").casefold()


def score(cases: list[dict[str, Any]], golden: dict[str, dict[str, Any]], headline: list[dict[str, Any]]) -> dict[str, Any]:
    """Every golden expected flag found with exact values in the case holding its email; no extra price_mismatch or
    duplicate_invoice flag (SPEC M4); the emails that make a case = golden `creates_case`."""
    results, used = [], set()
    case_of = {eid: c for c in cases for eid in c["emails"]}
    for eid, g in sorted(golden.items()):
        for exp in g.get("expected_flags", []):
            case = case_of.get(eid)
            candidates = [(i, f) for i, f in enumerate(case["flags"]) if f["type"] == exp["type"]] if case else []
            best, diffs = None, None
            for i, f in candidates:
                d = {k: (exp[k], f["facts"].get(k)) for k in COMPARE[exp["type"]] if k in exp and not _same(exp[k], f["facts"].get(k))}
                if case["supplier"] != exp["supplier"]:
                    d["supplier"] = (exp["supplier"], case["supplier"])
                got_ids = {e["id"] for e in f["evidence"]}
                if not set(exp.get("evidence", [])) <= got_ids:
                    d["evidence"] = (exp["evidence"], sorted(got_ids))
                if diffs is None or len(d) < len(diffs):
                    best, diffs = (case["case_id"], i), d
            if best:
                used.add(best)
            results.append({"email": eid, "type": exp["type"], "found": best is not None and not diffs,
                            "case": best[0] if best else None, "diffs": diffs if best else "no flag of this type"})
    extra = [(c["case_id"], f["type"], f["message"]) for c in cases for i, f in enumerate(c["flags"])
             if (c["case_id"], i) not in used]
    headline_keys = {(h["trigger_email"], h["type"]) for h in headline}
    head = [r for r in results if (r["email"], r["type"]) in headline_keys]
    in_case = {eid for c in cases for eid in c["emails"]}
    case_diff = sorted(eid for eid, g in golden.items() if g.get("creates_case", True) != (eid in in_case))
    return {
        "results": results, "extra": extra, "creates_case_diff": case_diff,
        "gates": {
            "reconcile.headline_6_of_6": len(head) == len(headline) and all(r["found"] for r in head),
            "reconcile.all_expected_flags": all(r["found"] for r in results),
            "reconcile.no_extra_mismatch_or_duplicate": not any(t in ("price_mismatch", "duplicate_invoice") for _, t, _ in extra),
            "reconcile.noise_no_case": not case_diff,
        },
    }


# -- CLI --------------------------------------------------------------------------------------------------------------
def load(root=None) -> tuple[list, dict, dict, list, dict, list, dict]:
    """Inputs from the committed dataset and cache: no network, no env file."""
    from fops import config
    from fops.cache import Store
    from fops.context import Context
    from fops.prices import Prices
    from pipeline import data, read_documents, triage as triage_stage

    project = config.load(root, load_env=False)
    ctx = Context(project=project, store=Store(project.cache_dir), prices=Prices.load())
    best = triage_stage.best_available(ctx)
    tri = {e: t for e, (t, _) in best.items()}
    stale = {e: label for e, (_, label) in best.items() if label}
    docs = read_documents.documents(ctx, tri)
    findings = json.loads((project.data_dir / "findings.json").read_text(encoding="utf-8"))
    return (data.emails(project.data_dir), tri, docs, data.suppliers(project.data_dir),
            data.golden(project.data_dir), findings["headline"], stale)


def report(cases: list[dict[str, Any]], scored: dict[str, Any], stale: dict[str, str],
           docs: dict[str, dict[str, Any]]) -> list[str]:
    lines = ["reconcile (offline, from the cache; no model call)"]
    if stale:
        lines.append(f"  inputs: triage for {len(stale)} emails is from an older prompt ({', '.join(sorted(set(stale.values())))})")
    stale_docs = sorted(k for k, d in docs.items() if d.get("stale"))
    if stale_docs:
        lines.append("  inputs: re-read pending, markdown only: " + ", ".join(
            f"{k} (cached from {docs[k]['analyzer']}, routed to {docs[k]['route']})" for k in stale_docs))
    for c in cases:
        lines.append(f"{c['case_id']} {c['supplier']}: emails {', '.join(c['emails'])}; docs {', '.join(c['documents']) or '-'}"
                     f"; needs_review {c['needs_review']}")
        for f in c["flags"]:
            lines.append(f"  FLAG {f['type']}: {f['message']}  [{', '.join(f['cites'])}]")
        for chk in c["checks"]:
            if not chk["ok"]:
                lines.append(f"  CHECK FAILED {chk['check']} {chk['doc']}: {chk['message']}")
        passed = sum(chk["ok"] for chk in c["checks"])
        if c["checks"]:
            lines.append(f"  checks: {passed}/{len(c['checks'])} passed")
        if c["risk_flags"]:
            lines.append(f"  risk flags: {', '.join(c['risk_flags'])}")
    lines.append("against golden.jsonl expected_flags")
    for r in scored["results"]:
        lines.append(f"  {r['email']} {r['type']:20} {'exact' if r['found'] else 'MISS'}"
                     + (f" {r['case']}" if r["case"] else "") + ("" if r["found"] else f"  {r['diffs']}"))
    lines += [f"  extra flag: {c} {t}: {m}" for c, t, m in scored["extra"]]
    if scored["creates_case_diff"]:
        lines.append(f"  creates_case differs from golden: {', '.join(scored['creates_case_diff'])}")
    lines.append("gates")
    lines += [f"  {g:42} {'PASS' if v else 'FAIL'}" for g, v in scored["gates"].items()]
    return lines


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="python -m pipeline.reconcile", description=__doc__.split("\n")[0])
    p.add_argument("--json", action="store_true", help="print the case records as JSON instead of the report")
    args = p.parse_args(argv)
    emails, tri, docs, suppliers, golden, headline, stale = load()
    cases = reconcile(emails, tri, docs, suppliers)
    if args.json:
        print(json.dumps(cases, indent=2, ensure_ascii=False))
        return 0
    scored = score(cases, golden, headline)
    print("\n".join(report(cases, scored, stale, docs)))
    return 0 if all(scored["gates"].values()) else 1


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    sys.exit(main())
