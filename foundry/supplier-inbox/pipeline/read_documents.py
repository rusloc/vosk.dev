"""Stage 2, document reading (SPEC 'Pipeline components' 2).

Each attachment goes to an analyzer by its email's triage type (fops.toml [stages.read-docs.routes]):
prebuilt-invoice for invoices and credit notes, the custom kestrel_quote / kestrel_contract analyzers (created from
pipeline/analyzers/*.json when missing or changed), prebuilt-layout (markdown only) for everything else. Confidence and
source grounding are on for the field analyzers only. Per document the cache keeps the markdown, the normalised fields
and the analyzer's usage object, keyed by PDF bytes + analyzer + definition + API version + the completion deployment
that analyzer resolves to (fops.analyzers.completion_deployment: custom analyzers through `completion_model`, prebuilt
ones through their CU alias, both via the CU defaults in fops.toml). Remapping one alias re-reads only its documents.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fops import analyzers
from fops.cache import make_key, sha256_bytes
from fops.context import Context
from fops.plan import PlannedCall, StagePlan
from pipeline import adapter, contracts, data, triage
from pipeline.tables import parse_price_rows

STAGE = "read-docs"
NO_MODEL = {"prebuilt-layout", "prebuilt-read"}  # content extraction only: no completion model, no contextualization


def route(triage_type: str, routes: dict[str, str], references: dict[str, str] | None = None,
          requires: dict[str, str] | None = None) -> str:
    """The analyzer for an attachment. A type listed in `requires` ([stages.read-docs.route_requires]) takes its route
    only when triage found that reference in the email; otherwise the attachment goes to the "*" route. A credit-note
    email that names no credit-note number carries a letter about a credit (em-028 / D17), not the credit note."""
    need = (requires or {}).get(triage_type)
    if need and not (references or {}).get(need):
        return routes["*"]
    return routes.get(triage_type, routes["*"])


def route_for(ctx: Context, triage_result: dict[str, Any]) -> str:
    cfg = ctx.stage_config(STAGE)
    return route(triage_result["type"], cfg["routes"], triage_result.get("references"), cfg.get("route_requires"))


def completion_model(ctx: Context, analyzer_id: str) -> str | None:
    """The deployment that prices and keys this analyzer's documents; None when it calls no model."""
    return None if analyzer_id in NO_MODEL else analyzers.completion_deployment(ctx.project, analyzer_id)


def doc_key(ctx: Context, analyzer_id: str, pdf: bytes) -> str:
    definition_sha = analyzers.definition(ctx.project, analyzer_id)[1] if analyzers.is_custom(ctx.project, analyzer_id) else "prebuilt"
    return make_key({
        "stage": STAGE,
        "pdf_sha256": sha256_bytes(pdf),
        "content_type": "application/pdf",
        "analyzer": analyzer_id,
        "definition": definition_sha,
        "api_version": ctx.project.cu.get("api_version"),
        "completion_model": completion_model(ctx, analyzer_id),
    })


def _folder(ctx: Context) -> str:
    return ctx.stage_config(STAGE).get("cache", "documents")


def plan(ctx: Context) -> StagePlan:
    prompt = triage.load_prompt(ctx)
    sp = StagePlan(STAGE)
    golden = None
    estimated: list[str] = []
    used_custom: set[str] = set()
    docs: list[PlannedCall] = []
    for email in data.emails(ctx.project.data_dir):
        attachments = [a for a in email["attachments"] if ctx.wanted(a["id"]) or ctx.wanted(email["id"])]
        if not attachments:
            continue
        result = triage.cached(ctx, email, prompt)
        if not result:  # estimate only: the golden triage stands in until triage is cached; --go is refused meanwhile
            golden = golden or data.golden(ctx.project.data_dir)
            estimated.append(email["id"])
        tri = result or golden[email["id"]]["triage"]
        kind = tri["type"]
        for att in attachments:
            pdf = data.attachment_bytes(ctx.project.data_dir, att)
            analyzer_id = route_for(ctx, tri)
            if analyzers.is_custom(ctx.project, analyzer_id):
                used_custom.add(analyzer_id)
            pages = data.page_count(pdf)
            model = completion_model(ctx, analyzer_id)
            key = doc_key(ctx, analyzer_id, pdf)
            docs.append(PlannedCall(
                stage=STAGE, item=att["id"], op="cu.analyze", target=analyzer_id, key=key,
                cached=ctx.store.get(_folder(ctx), att["id"], key) is not None, pages=pages,
                est_usd=ctx.prices.cu_estimate(pages, model), max_usd=ctx.prices.cu_estimate(pages, model, worst=True),
                note=f"{email['id']} {kind}" + ("" if result else " (type from golden: estimate)"),
            ))
    for analyzer_id in sorted(used_custom):
        _, sha = analyzers.definition(ctx.project, analyzer_id)
        state = ctx.store.read("analyzers", analyzer_id) or {}
        sp.calls.append(PlannedCall(
            stage=STAGE, item=analyzer_id, op="cu.create_analyzer", target=analyzer_id, key=sha,
            cached=state.get("definitionSha") == sha, note="GET first, PUT only if missing or changed; no charge named on Learn",
        ))
    sp.calls += docs
    used = sorted({c.target for c in docs if completion_model(ctx, c.target)})
    sp.notes.append(
        f"CU API {ctx.project.cu.get('api_version')}; completion deployment per analyzer (CU defaults in fops.toml): "
        + (", ".join(f"{a} -> {completion_model(ctx, a)}" for a in used) or "none in this plan")
        + "; prebuilt-layout has no model. Cost = pages (standard meter) + contextualization + completion tokens per "
        "Learn's invoice example; max column doubles the tokens."
    )
    if estimated:
        sp.final = False
        sp.notes.append(f"triage not cached for {len(estimated)} emails with attachments: routing estimated from golden types")
    return sp


def _ensure_analyzer(ctx: Context, call: PlannedCall) -> str:
    body, sha = analyzers.definition(ctx.project, call.target)
    live = ctx.foundry.cu_analyzer(call.target)
    if analyzers.live_sha(live) == sha:
        outcome = "already current"
    else:
        ctx.foundry.create_analyzer(analyzer_id=call.target, definition=body, key=sha)
        outcome = "created" if live is None else "replaced"
    ctx.store.put("analyzers", call.target, sha, {
        "definitionSha": sha, "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "outcome": outcome,
    })
    return f"  analyzer {call.target}: {outcome}"


def doc_kind(analyzer_id: str, triage_type: str | None, rows: list[dict[str, Any]]) -> str:
    """What reconcile treats a document as, from the analyzer it is routed to (never from what that analyzer guessed)."""
    if analyzer_id == "prebuilt-invoice":
        return "credit_note" if triage_type == "credit_note" else "invoice"
    if analyzer_id in NO_MODEL:
        return "price_list" if rows else "letter"
    return {"kestrel_quote": "quote", "kestrel_contract": "contract"}.get(analyzer_id, "other")


def documents(ctx: Context, triage_by_email: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Every cached document, re-adapted from its cached raw result with today's adapter (free, the cache is not
    written), plus `route` (today's analyzer for it, from `triage_by_email`), `kind` (from that route) and `stale`
    (read by another analyzer than today's route, e.g. D17 read by prebuilt-invoice before the route fix: a re-read is
    pending). Fields stay as read, for scoring; reconcile drops a stale document's fields (reconcile.usable)."""
    folder = _folder(ctx)
    emails = {e["id"]: e for e in data.emails(ctx.project.data_dir)}
    out: dict[str, dict[str, Any]] = {}
    for item in ctx.store.items(folder):
        rec = ctx.store.read(folder, item)
        if not rec:
            continue
        email_id = rec["email_id"]
        contents = ((rec.get("result") or {}).get("contents") or [None])[0]
        doc = adapter.normalize(item, email_id, rec["analyzer"], contents) if contents else rec["document"]
        tri = triage_by_email.get(email_id)
        today = route_for(ctx, tri) if tri else rec["analyzer"]
        rows = doc["rows"] or (parse_price_rows(doc["markdown"]) if today in NO_MODEL else [])
        out[item] = {**doc, "rows": rows, "route": today, "stale": today != rec["analyzer"],
                     "kind": doc_kind(today, tri["type"] if tri else None, rows),
                     "received": emails[email_id]["date"][:10] if email_id in emails else None}
    return out


def run(ctx: Context, sp: StagePlan) -> list[str]:
    if not sp.final:
        raise RuntimeError("read-docs plan is not final: run triage first")
    by_doc: dict[str, tuple[dict[str, Any], dict[str, Any]]] = {}
    for email in data.emails(ctx.project.data_dir):
        for att in email["attachments"]:
            by_doc[att["id"]] = (email, att)
    lines, failed = [], []
    for call in sp.to_run:
        if call.op == "cu.create_analyzer":
            lines.append(_ensure_analyzer(ctx, call))
    for call in sp.to_run:
        if call.op != "cu.analyze":
            continue
        email, att = by_doc[call.item]
        res = ctx.foundry.analyze(stage=STAGE, item=call.item, key=call.key, analyzer_id=call.target,
                                  data=data.attachment_bytes(ctx.project.data_dir, att), max_usd=call.max_usd)
        contents = (res.get("result") or {}).get("contents") or [{}]
        doc = adapter.normalize(call.item, email["id"], call.target, contents[0])
        errs = contracts.errors(doc, contracts.load("document"))
        if errs:
            failed.append(call.item)
            lines.append(f"  {call.item}: REJECTED ({'; '.join(errs[:3])}); not cached")
            continue
        ctx.store.put(_folder(ctx), call.item, call.key, {
            "stage": STAGE,
            "item": call.item,
            "email_id": email["id"],
            "analyzer": call.target,
            "api_version": ctx.project.cu.get("api_version"),
            "operation_id": res.get("operation_id"),
            "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "usage": res.get("usage"),
            "document": doc,
            "result": res.get("result"),
        })
        lines.append(f"  {call.item}: {call.target} {call.pages}p, {len(doc['fields'])} fields, "
                     f"{len(doc['line_items'])} items, {len(doc['rows'])} rows, min confidence {doc['min_confidence']}")
    lines.append(f"read-docs: {sum(1 for c in sp.to_run if c.op == 'cu.analyze') - len(failed)} cached, {len(failed)} rejected")
    return lines
