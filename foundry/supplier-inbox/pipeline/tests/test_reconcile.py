"""Reconciliation: every rule and every check with a passing and a failing case, case grouping, needs_review, scoring,
then the whole dataset twice: from perfect fakes (golden in, golden out) and from the committed cache."""

from __future__ import annotations

import copy
from datetime import date

import pytest

from pipeline import checks, data, read_documents, reconcile as rc, triage
from pipeline.tests import builders
from pipeline.tests.test_stages_offline import perfect_cu, perfect_openai
from fops.tests import fakes

DATA = fakes.ROOT / "data"
GOLDEN = data.golden(DATA)
EMAILS = {e["id"]: e for e in data.emails(DATA)}
SUPPLIERS = data.suppliers(DATA)
TRIAGE = {e: g["triage"] for e, g in GOLDEN.items()}


def doc(id_, kind, fields=None, items=None, email_id="em-x", received="2026-11-20", markdown="", rows=None, stale=False):
    return {
        "id": id_, "email_id": email_id, "kind": kind, "received": received, "markdown": markdown, "stale": stale,
        "fields": {k: {"value": v, "confidence": 0.3, "page": 1, "region": None} for k, v in (fields or {}).items()},
        "line_items": [{"sku": s, "description": None, "qty": q, "unit_price": p, "amount": a, "confidence": 0.3, "page": 1}
                       for s, q, p, a in (items or [])],
        "rows": rows or [], "min_confidence": 0.1,
    }


INV = dict(number="INV-2041", date="2026-11-20", due_date="2026-12-20", po_number="PO-7702", currency="EUR",
           subtotal=6390.0, tax=1469.7, total=7859.7)
INV_ITEMS = [("AF-M8-60", 1200, 4.8, 5760.0), ("AF-WA-M8", 300, 2.1, 630.0)]
QUOTE = doc("D01", "quote", dict(number="Q-118", date="2026-11-16", currency="EUR"),
            [("AF-M8-60", 1200, 4.35, 5220.0), ("AF-WA-M8", 300, 2.1, 630.0)], email_id="em-001", received="2026-11-16")
TERMS = "Payment terms: 30 days net from invoice date."


# -- dates ------------------------------------------------------------------------------------------------------------
def test_dates_after_lead_ins():
    assert rc.date_after(EMAILS["em-016"]["body"], rc.NEW_DATE, 2026)[0] == date(2026, 12, 5)
    assert rc.planned_in(EMAILS["em-007"]["body"], 2026)[0] == date(2026, 11, 26)
    assert rc.planned_in("We will not be able to ship on Thursday 26 November as planned.", 2026)[0] == date(2026, 11, 26)
    assert rc.date_after("Diese Preise gelten ab dem 01.01.2027 und", rc.EFFECTIVE_DATE)[0] == date(2027, 1, 1)
    assert rc.date_after("These prices take effect on 1 January 2027", rc.EFFECTIVE_DATE)[0] == date(2027, 1, 1)
    assert rc.date_after(EMAILS["em-027"]["body"], rc.NEW_DATE, 2026) is None  # "delivered today" is not a new date
    assert rc.date_after("revised ship date is 31 February 2026", rc.NEW_DATE, 2026) is None


# -- matching ---------------------------------------------------------------------------------------------------------
def test_match_quote_by_reference_po_then_supplier_and_sku():
    inv = doc("D05", "invoice", INV, INV_ITEMS, markdown="Our quotation Q-118")
    sup = {"D01": "Alder Fasteners", "D05": "Alder Fasteners"}
    named = rc.quotes_named(inv, {"references": {}}, {"Q-118"})
    assert named == ["Q-118"]  # printed on the invoice, not in the email
    assert rc.match_quote(inv, "Alder Fasteners", [QUOTE], sup, named, {})[1] == "quote reference"
    q, basis, evidence = rc.match_quote(inv, "Alder Fasteners", [QUOTE], sup, [], {"PO-7702": ("Q-118", "em-006")})
    assert (q["id"], basis, evidence[0]["id"]) == ("D01", "PO-7702 -> Q-118", "em-006")
    assert rc.match_quote(inv, "Alder Fasteners", [QUOTE], sup, [], {})[1] == "supplier and SKU"
    assert rc.match_quote(inv, "Brightline Timber", [QUOTE], sup, [], {})[0] is None  # another supplier's quote
    later = copy.deepcopy(QUOTE)
    later["fields"]["date"]["value"] = "2026-11-25"
    assert rc.match_quote(inv, "Alder Fasteners", [later], sup, [], {})[0] is None  # quoted after the invoice


# -- rules: a passing and a failing case each --------------------------------------------------------------------------
def test_price_mismatch_exact_amount_and_evidence():
    inv = doc("D05", "invoice", INV, INV_ITEMS)
    [f] = rc.price_mismatches(inv, QUOTE, "quote reference", [])
    assert (f["type"], f["amount"], f["currency"]) == ("price_mismatch", 540.0, "EUR")
    assert f["facts"].items() >= {"sku": "AF-M8-60", "qty": 1200, "unit_price_quoted": 4.35, "unit_price_invoiced": 4.8}.items()
    assert [e["id"] for e in f["evidence"]] == ["D05", "D01"] and f["cites"] == ["D05 p1", "D01 p1"]
    assert "overcharge 540.00 EUR" in f["message"]


def test_price_mismatch_not_raised_within_half_a_cent_and_signed_when_lower():
    close = doc("D05", "invoice", INV, [("AF-M8-60", 1200, 4.354, 5224.8)])
    assert rc.price_mismatches(close, QUOTE, "quote reference", []) == []
    lower = doc("D05", "invoice", INV, [("AF-M8-60", 100, 4.0, 400.0)])
    [f] = rc.price_mismatches(lower, QUOTE, "quote reference", [])
    assert f["amount"] == -35.0 and "undercharge 35.00" in f["message"]


def test_duplicate_invoice_same_supplier_number_total():
    a = doc("D07", "invoice", {"number": "INV-5512", "total": 3186.4, "currency": "EUR"}, email_id="em-010", received="2026-11-19")
    b = doc("D08", "invoice", {"number": "INV-5512", "total": 3186.40, "currency": "EUR"}, email_id="em-017", received="2026-11-23")
    sup = {"D07": "Brightline Timber", "D08": "Brightline Timber"}
    [f] = rc.duplicate_invoices([b, a], sup)
    assert f["facts"]["emails"] == ["em-010", "em-017"] and f["facts"]["documents"] == ["D07", "D08"]
    assert f["amount"] == 3186.4
    other_total = doc("D08", "invoice", {"number": "INV-5512", "total": 3186.41}, email_id="em-017")
    assert rc.duplicate_invoices([a, other_total], sup) == []
    assert rc.duplicate_invoices([a, b], {"D07": "Brightline Timber", "D08": "Alder Fasteners"}) == []


def test_stale_document_never_acts_as_an_invoice():
    """D17 before the route fix: prebuilt-invoice read the letter as INV-5498. Stale -> markdown only."""
    d09 = doc("D09", "invoice", {"number": "INV-5498", "total": 114.39}, email_id="em-022")
    d17 = doc("D17", "invoice", {"number": "INV-5498", "total": 114.39}, email_id="em-028", stale=True)
    sup = {"D09": "Brightline Timber", "D17": "Brightline Timber"}
    assert len(rc.duplicate_invoices([d09, d17], sup)) == 1
    assert rc.duplicate_invoices([d09, rc.usable(d17)], sup) == []
    assert rc.usable(d17)["fields"] == {} and rc.usable(d09) is d09


def test_delivery_delay_from_the_order_confirmation():
    f = rc.delivery_delay(EMAILS["em-016"], TRIAGE["em-016"], [EMAILS["em-007"]], TRIAGE)
    assert f["facts"] == {"po_number": "PO-7731", "planned_date": "2026-11-26", "new_date": "2026-12-05", "days_late": 9}
    assert [e["id"] for e in f["evidence"]] == ["em-016", "em-007"] and f["date"] == "2026-12-05"
    alone = rc.delivery_delay(EMAILS["em-016"], TRIAGE["em-016"], [], TRIAGE)  # no confirmation: "as planned" in the notice
    assert alone["facts"]["days_late"] == 9 and [e["id"] for e in alone["evidence"]] == ["em-016", "em-016"]


def test_no_delivery_delay_without_a_later_revised_date():
    assert rc.delivery_delay(EMAILS["em-027"], TRIAGE["em-027"], [EMAILS["em-006"]], TRIAGE) is None
    earlier = EMAILS["em-016"] | {"body": EMAILS["em-016"]["body"].replace("Saturday 5 December 2026", "Tuesday 24 November 2026")}
    assert rc.delivery_delay(earlier, TRIAGE["em-016"], [EMAILS["em-007"]], TRIAGE) is None


def _rows(spec):
    return [{"sku": s, "description": None, "price_2026": a, "price_2027": b} for s, a, b in spec]


def test_price_increase_per_row():
    d = doc("D13", "price_list", markdown="These prices take effect on 1 January 2027.",
            rows=_rows([("DT-CL-180D", 149.0, 157.94), ("DT-CL-IMP", 119.0, 126.14), ("DT-CD-ANG", 64.0, 64.0)]))
    f = rc.price_increase(d, EMAILS["em-013"])
    assert f["facts"].items() >= {"effective": "2027-01-01", "sku_prefix": "DT-CL-", "percent": 6.0, "rows_affected": 2,
                               "rows_total": 3, "every_prefixed_row_rose": True, "rows_lower": 0}.items()
    assert [e["field"] for e in f["evidence"]] == ["effective", "rows[DT-CL-180D]", "rows[DT-CL-IMP]"]


def test_price_increase_none_when_nothing_rises_and_a_range_when_uneven():
    flat = doc("D14", "price_list", rows=_rows([("CC-GRU-5", 14.5, 14.5), ("CC-LAS-25", 19.8, 19.0)]))
    assert rc.price_increase(flat, EMAILS["em-023"]) is None
    uneven = doc("D14", "price_list", rows=_rows([("CC-FAS-10W", 10.0, 10.4), ("CC-GRU-5", 10.0, 11.0), ("CC-X-1", 5.0, 4.0)]))
    f = rc.price_increase(uneven, EMAILS["em-023"])
    assert f["facts"]["percent"] is None and f["facts"]["percent_range"] == [4.0, 10.0] and f["facts"]["sku_prefix"] == "CC-"
    assert "1 rows fall" in f["message"]


def test_renewal_deadline():
    d = doc("D15", "contract", {"number": "FI-SA-2024-017", "renewal_date": "2027-03-31", "notice_period_days": 60})
    f = rc.renewal_deadline(d)
    assert f["facts"]["deadline"] == "2027-01-30" and f["date"] == "2027-01-30"
    assert rc.renewal_deadline(doc("D15", "contract", {"renewal_date": "2027-03-31"})) is None


def test_bank_detail_change_always_flags_and_changes_no_record():
    suppliers = copy.deepcopy(SUPPLIERS)
    d10 = doc("D10", "invoice", {"number": "RE-88213", "iban": "DE00 0000 0000 0012 3456 78"}, email_id="em-012")
    f = rc.bank_detail_change(EMAILS["em-019"], TRIAGE["em-019"], suppliers, [d10], {"D10": "Corvane Coatings"})
    assert f["facts"].items() >= {"sender_domain": "corvane-coatlngs.example", "genuine_domain": "corvane-coatings.example",
                               "genuine_iban": "DE00 0000 0000 0012 3456 78", "requested_iban": "LT00 0000 0000 0000 9999",
                               "iban_differs": True, "action_taken": "none"}.items()
    assert [e["id"] for e in f["evidence"]] == ["em-019", "em-019", "D10"]
    assert suppliers == SUPPLIERS
    assert rc.bank_detail_change(EMAILS["em-012"], TRIAGE["em-012"], suppliers, [d10], {}) is None


# -- checks: pass and fail each ---------------------------------------------------------------------------------------
def _checks(inv, quote=None, basis=None, named=(), quotes=frozenset(), orders=None):
    return {(c["check"], c["ok"]) for c in rc.invoice_checks(inv, quote, basis, list(named), set(quotes), orders)}


def test_invoice_checks_all_pass_on_a_clean_invoice():
    inv = doc("D05", "invoice", INV, INV_ITEMS, markdown=TERMS)
    got = _checks(inv, QUOTE, "quote reference", ["Q-118"], {"Q-118"}, {"AF-M8-60": (1200.0, "em-006")})
    assert {name for name, _ in got} == {"line_maths", "line_sum", "total", "due_date_terms", "po_number", "quote_known",
                                          "currency", "qty_vs_quote", "qty_vs_order"}
    assert all(ok for _, ok in got)


@pytest.mark.parametrize("change,failing", [
    ({"items": [("AF-M8-60", 1200, 4.8, 5700.0), ("AF-WA-M8", 300, 2.1, 630.0)]}, {"line_maths", "line_sum"}),
    ({"fields": {"subtotal": 6300.0, "total": 7769.7}}, {"line_sum"}),
    ({"fields": {"total": 7900.0}}, {"total"}),
    ({"fields": {"due_date": "2026-12-30"}}, {"due_date_terms"}),
    ({"fields": {"po_number": None}}, {"po_number"}),
    ({"fields": {"po_number": "7702"}}, {"po_number"}),  # a bare number the adapter could not restore
    ({"fields": {"currency": "GBP"}}, {"currency"}),
    ({"items": [("AF-M8-60", 1300, 4.8, 6240.0)], "fields": {"subtotal": 6240.0, "tax": 1435.2, "total": 7675.2}},
     {"qty_vs_quote", "qty_vs_order"}),
])
def test_invoice_checks_fail(change, failing):
    inv = doc("D05", "invoice", INV | change.get("fields", {}), change.get("items", INV_ITEMS), markdown=TERMS)
    got = _checks(inv, QUOTE, "quote reference", [], {"Q-118"}, {"AF-M8-60": (1200.0, "em-006")})
    assert {name for name, ok in got if not ok} == failing


def test_quote_known_fails_for_a_quote_not_in_the_mailbox():
    inv = doc("D11", "invoice", INV, INV_ITEMS, markdown=TERMS)
    assert ("quote_known", False) in _checks(inv, named=["DT-Q-999"], quotes={"Q-118"})


def test_quantities_compare_only_against_the_quote_the_order_was_placed_on():
    inv = doc("D07", "invoice", INV, [("AF-M8-60", 5000, 4.35, 21750.0)], markdown=TERMS)
    assert not any(name == "qty_vs_quote" for name, _ in _checks(inv, QUOTE, "supplier and SKU"))


def test_credit_notes_get_the_arithmetic_checks_only():
    cn = doc("D16", "credit_note", {"subtotal": 64.0, "tax": 14.72, "total": 78.72}, [("DT-CD-ANG", 1, 64.0, 64.0)])
    assert {name for name, _ in _checks(cn)} == {"line_maths", "line_sum", "total"}


def test_order_lines_from_the_confirmation_text():
    assert rc.order_lines([EMAILS["em-006"]], TRIAGE) == {"PO-7702": {"AF-M8-60": (1200.0, "em-006"), "AF-WA-M8": (300.0, "em-006")}}


# -- cases and needs_review -------------------------------------------------------------------------------------------
def test_cases_group_by_supplier_thread_and_reference():
    groups = rc.group_cases(list(EMAILS.values()), TRIAGE, {}, {})
    flat = [e for g in groups for e in g]
    assert not {"em-003", "em-011", "em-018", "em-029"} & set(flat)  # noise makes no case
    assert ["em-009", "em-021", "em-027"] in groups  # Elmfield's PO-7702 thread, not merged into Alder's PO-7702
    assert ["em-001", "em-006", "em-014", "em-026"] in groups and ["em-012", "em-019"] in groups
    assert len(flat) == len(set(flat)) == 26


def test_needs_review_from_flags_risk_and_checks_not_from_confidence():
    d06 = doc("D06", "invoice", INV | {"number": "INV-2036", "po_number": "PO-7688"}, INV_ITEMS, email_id="em-008", markdown=TERMS)
    triage = {"em-008": TRIAGE["em-008"]}
    [case] = rc.reconcile([EMAILS["em-008"]], triage, {"D06": d06}, SUPPLIERS)
    assert case["needs_review"] is False and case["min_confidence"] == {"D06": 0.1}  # low confidence alone: no review
    bad = copy.deepcopy(d06)
    bad["fields"]["total"]["value"] = 9999.0
    [case] = rc.reconcile([EMAILS["em-008"]], triage, {"D06": bad}, SUPPLIERS)
    assert case["needs_review"] is True and case["review_reasons"] == ["check total D06"]
    [case] = rc.reconcile([EMAILS["em-019"]], {"em-019": TRIAGE["em-019"]}, {}, SUPPLIERS)
    assert case["review_reasons"][:2] == ["flag bank_detail_change", "risk bank_detail_change"]


def test_reconcile_changes_none_of_its_inputs():
    emails, docs = copy.deepcopy(list(EMAILS.values())), {"D01": copy.deepcopy(QUOTE)}
    triage, suppliers = copy.deepcopy(TRIAGE), copy.deepcopy(SUPPLIERS)
    rc.reconcile(emails, triage, docs, suppliers)
    assert (emails, triage, docs, suppliers) == (list(EMAILS.values()), TRIAGE, {"D01": QUOTE}, SUPPLIERS)


# -- the whole dataset ------------------------------------------------------------------------------------------------
@pytest.fixture
def perfect(tmp_path):
    """Triage + read-docs run on perfect fakes into a temporary cache, then documents re-adapted from it."""
    ctx = fakes.context(tmp_path)
    ctx.foundry = fakes.foundry(ctx, openai=perfect_openai())
    triage.run(ctx, triage.plan(ctx))
    ctx.foundry = fakes.foundry(ctx, cu=perfect_cu())
    read_documents.run(ctx, read_documents.plan(ctx))
    return ctx


def _headline():
    import json

    return json.loads((DATA / "findings.json").read_text(encoding="utf-8"))["headline"]


def test_perfect_inputs_give_every_planted_finding_and_nothing_else(perfect):
    best = {e: t for e, (t, _) in triage.best_available(perfect).items()}
    docs = read_documents.documents(perfect, best)
    assert docs["D17"]["kind"] == "letter" and not docs["D17"]["stale"]
    cases = rc.reconcile(list(EMAILS.values()), best, docs, SUPPLIERS)
    scored = rc.score(cases, GOLDEN, _headline())
    assert all(scored["gates"].values()), scored
    assert scored["extra"] == [] and len(cases) == 14
    assert sum(len(c["flags"]) for c in cases) == 7


def test_score_fails_on_a_missing_flag_a_wrong_value_and_an_extra_mismatch(perfect):
    best = {e: t for e, (t, _) in triage.best_available(perfect).items()}
    cases = rc.reconcile(list(EMAILS.values()), best, read_documents.documents(perfect, best), SUPPLIERS)
    wrong = copy.deepcopy(cases)
    alder = next(c for c in wrong if "em-014" in c["emails"])
    alder["flags"][0]["facts"]["amount"] = 539.0
    s = rc.score(wrong, GOLDEN, _headline())
    assert s["gates"]["reconcile.headline_6_of_6"] is False  # a wrong value is a miss of that finding, not an extra flag
    assert s["results"][1]["diffs"] == {"amount": (540.0, 539.0)}
    missing = copy.deepcopy(cases)
    next(c for c in missing if "em-016" in c["emails"])["flags"] = []
    assert rc.score(missing, GOLDEN, _headline())["gates"]["reconcile.headline_6_of_6"] is False
    extra = copy.deepcopy(cases)
    extra[-1]["flags"].append({**alder["flags"][0], "facts": {**alder["flags"][0]["facts"], "amount": 540.0}})
    assert rc.score(extra, GOLDEN, _headline())["gates"]["reconcile.no_extra_mismatch_or_duplicate"] is False


def test_documents_are_re_adapted_from_the_cached_raw_result_and_marked_stale(perfect):
    rec = perfect.store.read("documents", "D10")
    content = rec["result"]["contents"][0]
    content["fields"]["PONumber"]["valueString"] = "7695"
    content["markdown"] += "\nIhre Bestellnummer PO-7695\n"
    rec["document"]["fields"]["po_number"]["value"] = "7695"  # what the 12-03 adapter stored
    perfect.store.put("documents", "D10", rec["key"], rec)
    best = {e: t for e, (t, _) in triage.best_available(perfect).items()}
    assert read_documents.documents(perfect, best)["D10"]["fields"]["po_number"]["value"] == "PO-7695"
    perfect.project.raw["stages"]["read-docs"]["route_requires"] = {}  # the 12-03 rule: D17 -> prebuilt-invoice
    d17 = read_documents.documents(perfect, best)["D17"]
    assert d17["stale"] and d17["route"] == "prebuilt-invoice" and d17["analyzer"] == "prebuilt-layout"


def test_checks_name_the_pending_triage_and_keep_the_gates_unjudged(perfect):
    perfect.project.raw["stages"]["triage"]["prompt_version"] = "triage-v9"  # every cached file is now stale
    perfect.only = {"em-019"}
    perfect.foundry = fakes.foundry(perfect, openai=perfect_openai())
    triage.run(perfect, triage.plan(perfect))
    perfect.only = None
    lines, gates = checks.run(perfect)
    text = "\n".join(lines)
    assert "triage: 1/30" in text and "PENDING: 29 cached only for an older prompt / model (triage-v2" in text
    assert "projection over 1 current + 29 stale (NOT a gate): type 30/30" in text
    assert gates["triage.type_28_of_30"] is None and gates["triage.em019_flags"] is True
    assert any("triage.type_28_of_30" in line and "pending: 29 stale" in line for line in lines)


def test_the_committed_cache_reconciles_to_every_planted_finding():
    emails, tri, docs, suppliers, golden, headline, _ = rc.load(fakes.ROOT)
    scored = rc.score(rc.reconcile(emails, tri, docs, suppliers), golden, headline)
    assert all(scored["gates"].values()), scored
