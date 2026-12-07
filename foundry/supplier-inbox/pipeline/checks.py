"""`checks`: score the cached outputs against data/golden.jsonl (offline, free). SPEC M3 'Accept'.

Triage: per-field accuracy over the cached emails; gates: type >= 28/30, em-019 carries bank_detail_change +
lookalike_domain + embedded_instruction, the four noise emails make no case (type noise). Triage reads the email text
only, so a golden reference that appears only in the attachments (em-014 Q-118, em-017 PO-7708, em-028 INV-5498) is left
out of the triage reference score; read-docs covers those through the document fields and must_contain strings.
Documents: per header field precision (correct / extracted) and recall (correct / expected); header accuracy on
digital documents >= 0.95 with scans and the photo reported separately; line-item F1 >= 0.90; D13 parses to every row.
Documents are re-adapted from their cached raw results with today's adapter (read_documents.documents), so an adapter
fix re-scores for free. A triage file cached for an older prompt is stale: it is not scored and gates over all 30 stay
None, but the output names the pending emails and shows a labelled projection over current + stale results.
Arithmetic stays in code; the cache is never written here.
"""

from __future__ import annotations

import re
from collections import defaultdict
from typing import Any

from fops.context import Context
from pipeline import data, read_documents, triage

TRIAGE_FIELDS = ["type", "intent", "urgency", "supplier", "language", "references", "risk_flags"]
HEADER_FIELDS = {  # contract fields scored per document kind; price_clause_summary is free text, not scored
    "invoice": ["number", "date", "due_date", "po_number", "supplier_name", "currency", "subtotal", "tax", "total", "iban"],
    "credit_note": ["number", "date", "supplier_name", "currency", "subtotal", "tax", "total"],
    "quote": ["number", "date", "valid_until", "supplier_name", "currency", "subtotal", "tax", "total"],
    "contract": ["number", "supplier_name", "title", "renewal_date", "notice_period_days", "auto_renews"],
}
TOL = 0.005


def norm_text(v: Any) -> str:
    return re.sub(r"\s+", " ", str(v)).strip().rstrip(".").casefold()


def same(expected: Any, got: Any) -> bool:
    if got is None:
        return expected is None
    if isinstance(expected, bool) or isinstance(got, bool):
        return expected is got or str(expected).lower() == str(got).lower()
    if isinstance(expected, (int, float)):
        try:
            return abs(float(expected) - float(got)) <= TOL
        except (TypeError, ValueError):
            return False
    if isinstance(expected, str) and re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9 ]+", expected):  # IBAN: ignore spacing
        return expected.replace(" ", "") == str(got).replace(" ", "")
    return norm_text(expected) == norm_text(got)


def contains_number(markdown: str, text: str) -> bool:
    """`text` in the markdown, a decimal number also with a decimal comma ("93.00" or "93,00": D17's scan, 12-03)."""
    if text in markdown:
        return True
    m = re.fullmatch(r"(\d[\d,]*)\.(\d+)", text)
    return bool(m) and f"{m.group(1).replace(',', '.')},{m.group(2)}" in markdown


def same_item(expected: dict[str, Any], got: dict[str, Any]) -> bool:
    return (norm_text(expected["sku"]) == norm_text(got.get("sku") or "")
            and all(same(expected[k], got.get(k)) for k in ("qty", "unit_price", "amount")))


def f1(tp: int, n_pred: int, n_true: int) -> float | None:
    if n_pred == 0 and n_true == 0:
        return None
    p = tp / n_pred if n_pred else 0.0
    r = tp / n_true if n_true else 0.0
    return 0.0 if p + r == 0 else 2 * p * r / (p + r)


def attachment_only_refs(golden_triage: dict[str, Any], email: dict[str, Any] | None) -> dict[str, str]:
    """Golden references the email's subject and body never mention: triage cannot see them."""
    if email is None:
        return {}
    text = f"{email['subject']}\n{email['body']}"
    return {k: v for k, v in golden_triage["references"].items() if v and v not in text}


def score_triage(golden: dict[str, dict[str, Any]], predicted: dict[str, dict[str, Any]],
                 emails: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    """With `emails`, references found only in the attachments are dropped from both sides before comparing."""
    per_field: dict[str, list[int]] = {f: [0, 0] for f in TRIAGE_FIELDS}
    misses: list[str] = []
    excluded: list[str] = []
    for eid, g in sorted(golden.items()):
        p = predicted.get(eid)
        if p is None:
            continue
        exp = g["triage"]
        skip = attachment_only_refs(exp, (emails or {}).get(eid))
        excluded += [f"{eid} {k} {v}" for k, v in skip.items()]
        for f in TRIAGE_FIELDS:
            if f == "risk_flags":
                ok = set(exp[f]) == set(p[f])
            elif f == "references":
                ok = ({k: v for k, v in exp[f].items() if k not in skip}
                      == {k: v for k, v in p[f].items() if k not in skip})
            else:
                ok = exp[f] == p[f]
            per_field[f][0] += ok
            per_field[f][1] += 1
            if f == "type" and not ok:
                misses.append(f"{eid}: {p[f]} (expected {exp[f]})")
    noise = [eid for eid, g in golden.items() if g["triage"]["type"] == "noise"]
    em019 = predicted.get("em-019")
    complete = len(predicted) >= len(golden)
    return {
        "scored": len(predicted),
        "total": len(golden),
        "fields": per_field,
        "type_misses": misses,
        "attachment_only_refs": excluded,
        "gates": {
            "triage.type_28_of_30": (per_field["type"][0] >= 28) if complete else None,
            "triage.em019_flags": ({"bank_detail_change", "lookalike_domain", "embedded_instruction"} <= set(em019["risk_flags"]))
            if em019 else None,
            "triage.noise_no_case": all(predicted[e]["type"] == "noise" for e in noise) if all(e in predicted for e in noise) else None,
        },
    }


def score_documents(golden: dict[str, dict[str, Any]], docs: dict[str, dict[str, Any]]) -> dict[str, Any]:
    fields: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])  # correct, extracted, expected
    by_format: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # correct, expected
    items = [0, 0, 0]  # tp, predicted, expected
    rows: dict[str, tuple[int, int]] = {}
    must: dict[str, list[str]] = {}
    routing: list[str] = []
    expected_docs = [d | {"email_id": g["email_id"]} for g in golden.values() for d in g["documents"]]
    for exp in expected_docs:
        rec = docs.get(exp["id"])
        if rec is None:
            continue
        doc = rec["document"]
        routed = doc.get("route", doc["analyzer"])  # today's route; a raw cache record has only its analyzer
        if routed.replace("_", "-") != exp["analyzer"]:  # golden keeps SPEC's kestrel-*; CU ids need "_"
            routing.append(f"{exp['id']}: routed to {routed}, golden {exp['analyzer']}")
        if routed != doc["analyzer"]:
            routing.append(f"{exp['id']}: cached from {doc['analyzer']}, routed today to {routed}: re-read pending (paid)")
        fmt = "digital" if exp["format"] == "digital" else "scan/photo"
        for name in HEADER_FIELDS.get(exp["kind"], []):
            if name not in exp["fields"]:
                continue
            got = (doc["fields"].get(name) or {}).get("value")
            ok = same(exp["fields"][name], got)
            acc = fields[name]
            acc[0] += ok
            acc[1] += got is not None
            acc[2] += 1
            by_format[fmt][0] += ok
            by_format[fmt][1] += 1
        if exp.get("line_items") is not None:
            pred = list(doc["line_items"])
            tp = 0
            for e in exp["line_items"]:
                hit = next((i for i, g in enumerate(pred) if same_item(e, g)), None)
                if hit is not None:
                    tp += 1
                    pred.pop(hit)
            items[0] += tp
            items[1] += len(doc["line_items"])
            items[2] += len(exp["line_items"])
        if exp.get("rows"):
            got_rows = {(r["sku"], r["price_2026"], r["price_2027"]) for r in doc["rows"]}
            hit = sum((r["sku"], r["price_2026"], r["price_2027"]) in got_rows for r in exp["rows"])
            rows[exp["id"]] = (hit, len(exp["rows"]))
        if exp.get("must_contain"):
            must[exp["id"]] = [s for s in exp["must_contain"] if not contains_number(doc["markdown"], s)]
    digital = by_format.get("digital", [0, 0])
    item_f1 = f1(*items)
    complete = len(docs) >= len(expected_docs)
    d13 = rows.get("D13")
    return {
        "scored": len([e for e in expected_docs if e["id"] in docs]),
        "total": len(expected_docs),
        "fields": dict(fields),
        "by_format": dict(by_format),
        "items": items,
        "item_f1": item_f1,
        "rows": rows,
        "must_contain_missing": must,
        "routing": routing,
        "gates": {
            "docs.header_digital_0.95": (digital[0] / digital[1] >= 0.95) if complete and digital[1] else None,
            "docs.line_item_f1_0.90": (item_f1 >= 0.90) if complete and item_f1 is not None else None,
            "docs.d13_all_rows": (d13[0] == d13[1]) if d13 else None,
        },
    }


def _pct(a: int, b: int) -> str:
    return f"{a}/{b} = {a / b:.2f}" if b else "n/a"


def run(ctx: Context) -> tuple[list[str], dict[str, bool | None]]:
    golden = data.golden(ctx.project.data_dir)
    prompt = triage.load_prompt(ctx)
    emails = {e["id"]: e for e in data.emails(ctx.project.data_dir)}
    best = triage.best_available(ctx, prompt)
    predicted = {eid: t for eid, (t, stale) in best.items() if stale is None}
    stale = {eid: label for eid, (_, label) in best.items() if label is not None}
    docs = {k: {"document": v} for k, v in read_documents.documents(ctx, {e: t for e, (t, _) in best.items()}).items()}

    t = score_triage(golden, predicted, emails)
    lines = [f"checks against data/golden.jsonl (offline)",
             f"triage: {t['scored']}/{t['total']} emails cached for the current prompt and model ({prompt.version}, {prompt.model})"]
    for f, (ok, n) in t["fields"].items():
        if n:
            lines.append(f"  {f:12} {_pct(ok, n)}")
    lines += [f"  type miss: {m}" for m in t["type_misses"]]
    if t["attachment_only_refs"]:
        lines.append("  references only in the attachments, not scored in triage: " + ", ".join(t["attachment_only_refs"]))
    pending: dict[str, str] = {}
    if stale:
        by_label: dict[str, list[str]] = defaultdict(list)
        for eid, label in sorted(stale.items()):
            by_label[label].append(eid)
        for label, ids in by_label.items():
            lines.append(f"  PENDING: {len(ids)} cached only for an older prompt / model ({label}), not scored: {', '.join(ids)}")
        missing = len(golden) - len(predicted) - len(stale)
        lines.append(f"  re-triage pending: {len(stale) + missing} emails (paid; `python -m fops plan triage` prints the digest)")
        proj = score_triage(golden, {eid: tr for eid, (tr, _) in best.items()}, emails)
        lines.append(f"  projection over {len(predicted)} current + {len(stale)} stale (NOT a gate): "
                     + ", ".join(f"{f} {ok}/{n}" for f, (ok, n) in proj["fields"].items() if n)
                     + "; " + ", ".join(f"{g} {'PASS' if v else 'FAIL' if v is False else 'None'}"
                                        for g, v in proj["gates"].items() if t["gates"][g] is None))
        for g, v in t["gates"].items():
            if v is None:
                pending[g] = f"pending: {len(stale)} stale triage files ({', '.join(sorted(set(stale.values())))})"

    d = score_documents(golden, docs)
    lines.append(f"documents: {d['scored']}/{d['total']} cached (scored as cached, whatever triage routed them)")
    for name, (ok, extracted, expected) in sorted(d["fields"].items()):
        lines.append(f"  {name:20} precision {_pct(ok, extracted)}   recall {_pct(ok, expected)}")
    for fmt, (ok, n) in sorted(d["by_format"].items()):
        lines.append(f"  header fields, {fmt:10} {_pct(ok, n)}")
    tp, n_pred, n_true = d["items"]
    if n_true:
        lines.append(f"  line items: {tp} matched, {n_pred} extracted, {n_true} expected, F1 "
                     f"{'n/a' if d['item_f1'] is None else f'{d['item_f1']:.2f}'}")
    for doc_id, (hit, n) in sorted(d["rows"].items()):
        lines.append(f"  price-list rows {doc_id}: {_pct(hit, n)}")
    for doc_id, missing in sorted(d["must_contain_missing"].items()):
        lines.append(f"  {doc_id} markdown: " + ("all expected strings present" if not missing else f"missing {missing}"))
    lines += [f"  routing: {r}" for r in d["routing"]]

    gates = {**t["gates"], **d["gates"]}
    lines.append("gates (None = not enough cached to judge)")
    lines += [f"  {name:28} {'PASS' if v else 'FAIL' if v is False else 'None'}"
              + (f"  ({pending[name]})" if v is None and name in pending else "") for name, v in gates.items()]
    return lines, gates
