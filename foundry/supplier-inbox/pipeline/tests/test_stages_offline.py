"""Both stages end to end against fake Foundry clients fed from golden.jsonl: plan -> run -> cache -> second run makes
zero calls -> checks pass. Also: the ledger gets one line per call and nothing else is written."""

from __future__ import annotations

import pytest

from fops import ledger
from fops.cache import sha256_bytes
from fops.tests import fakes
from pipeline import checks, data, read_documents, triage
from pipeline.tests import builders

DATA = fakes.ROOT / "data"
GOLDEN = data.golden(DATA)
DOCS = {d["id"]: d for g in GOLDEN.values() for d in g["documents"]}


def perfect_openai() -> fakes.FakeOpenAI:
    by_input = {triage.model_input(e): builders.model_answer(GOLDEN[e["id"]]["triage"]) for e in data.emails(DATA)}
    return fakes.FakeOpenAI(lambda req: fakes.response(by_input[req["input"]]))


def perfect_cu() -> fakes.FakeCU:
    by_hash = {}
    for email in data.emails(DATA):
        for att in email["attachments"]:
            by_hash[sha256_bytes(data.attachment_bytes(DATA, att))] = att["id"]

    def contents(analyzer_id: str, pdf: bytes):
        doc = DOCS[by_hash[sha256_bytes(pdf)]]
        if analyzer_id == "prebuilt-invoice":
            return builders.invoice_content(doc)
        if analyzer_id == "prebuilt-layout":
            return builders.layout_content(doc, german=doc["language"] == "de")
        return builders.custom_content(doc)

    return fakes.FakeCU(contents)


@pytest.fixture
def ctx(tmp_path):
    return fakes.context(tmp_path)


def test_triage_runs_once_then_replays_with_zero_calls(ctx):
    oa = perfect_openai()
    plan = triage.plan(ctx)
    assert len(plan.to_run) == 30 and plan.final
    ctx.foundry = fakes.foundry(ctx, openai=oa)
    lines = triage.run(ctx, plan)
    assert lines[-1] == "triage: 30 cached, 0 rejected" and len(oa.requests) == 30
    assert len(ledger.read(ctx.project.ledger_path)) == 30
    again = triage.plan(ctx)
    assert again.to_run == [] and again.totals()["cached"] == 30
    rec = ctx.store.read("triage", "em-019")
    assert rec["triage"]["risk_flags"] == ["bank_detail_change", "lookalike_domain", "embedded_instruction"]
    assert set(rec["response"]) == {"id", "model", "status", "usage"}  # no prompt or body stored with the response


def test_rejected_model_output_is_not_cached(ctx):
    oa = fakes.FakeOpenAI(lambda req: fakes.response({"type": "spam"}))
    ctx.only = {"em-003"}
    ctx.foundry = fakes.foundry(ctx, openai=oa)
    lines = triage.run(ctx, triage.plan(ctx))
    assert "REJECTED" in lines[0] and ctx.store.read("triage", "em-003") is None
    assert len(ledger.read(ctx.project.ledger_path)) == 1  # the paid call is still on the ledger


def test_read_docs_waits_for_triage_then_reads_creates_analyzers_and_replays(ctx):
    assert read_documents.plan(ctx).final is False
    ctx.foundry = fakes.foundry(ctx, openai=perfect_openai())
    triage.run(ctx, triage.plan(ctx))

    plan = read_documents.plan(ctx)
    assert plan.final
    t = plan.totals()
    assert (t["paid_calls"], t["pages"]) == (17, 21)
    assert [c.item for c in plan.to_run if c.op == "cu.create_analyzer"] == ["kestrel_contract", "kestrel_quote"]

    cu = perfect_cu()
    ctx.foundry = fakes.foundry(ctx, cu=cu)
    lines = read_documents.run(ctx, plan)
    assert lines[-1] == "read-docs: 17 cached, 0 rejected"
    assert sorted(cu.created) == ["kestrel_contract", "kestrel_quote"] and len(cu.analyze_calls) == 17
    assert cu.analyzers["kestrel_quote"]["models"] == {"completion": "gpt-5.4-mini"}

    again = read_documents.plan(ctx)
    assert again.to_run == []  # second run: zero paid calls, analyzers known current
    rec = ctx.store.read("documents", "D05")
    assert rec["usage"] == fakes.CU_USAGE and rec["document"]["fields"]["number"]["value"] == "INV-2041"

    report, gates = checks.run(ctx)
    assert all(v is True for v in gates.values()), "\n".join(report)
    assert not any(line.startswith("  routing:") for line in report)  # D17 (em-028 names no credit note) -> layout
    assert ctx.store.read("documents", "D17")["analyzer"] == "prebuilt-layout"
    rows = ledger.read(ctx.project.ledger_path)
    assert sum(r["op"] == "cu.analyze" for r in rows) == 17 and sum(r["op"] == "cu.create_analyzer" for r in rows) == 2


def test_analyzer_already_current_is_not_recreated(ctx):
    ctx.foundry = fakes.foundry(ctx, openai=perfect_openai())
    triage.run(ctx, triage.plan(ctx))
    from fops import analyzers

    body, _ = analyzers.definition(ctx.project, "kestrel_quote")
    cu = perfect_cu()
    cu.analyzers["kestrel_quote"] = body
    ctx.only = {"D01"}
    ctx.foundry = fakes.foundry(ctx, cu=cu)
    lines = read_documents.run(ctx, read_documents.plan(ctx))
    assert "analyzer kestrel_quote: already current" in lines[0] and cu.created == []
