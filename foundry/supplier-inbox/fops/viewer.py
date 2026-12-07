"""`fops viewer`: one self-contained HTML page that replays the committed run (offline, free, no Azure call).

Reads data/ (emails, golden), cache/triage, cache/documents, cache/analyzers and cache/ledger.jsonl, scores them with
pipeline.checks (the same functions `fops checks` uses) and writes one HTML file with the data embedded as JSON:
click an email, see its triage next to golden, its PDFs next to what Content Understanding read from them, and each
call's telemetry; a Run tab holds the ledger, a per-call timeline and the M3 gates.

    .venv\\Scripts\\python.exe -m fops viewer [--out PATH]

Default output: <repo>/.log/report/<today>-supplier-inbox-run.html. The PDFs are linked by a path relative to the
output file, so the page works when opened from disk inside the repo. The env file is not loaded; no ids, endpoints or
operation ids are written, only what the ledger and cache already hold that is safe to show (models, usage, timings).
Costs are shown as recorded and repriced from the recorded usage with today's prices.toml (Prices.ledger_usd).

This page reads the supplier-inbox pipeline modules (triage, read_documents, checks, data), so it is the one part of
fops tied to this showcase; the CLI imports it only for the `viewer` command.
"""

from __future__ import annotations

import json
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fops import config, ledger as fledger, runs
from fops.cache import Store
from fops.context import Context
from fops.prices import Prices
from pipeline import checks, data, read_documents, triage

TELEMETRY_REPORT = "2026-12-03-foundry-telemetry.html"


def repo_root(project_root: Path) -> Path:
    """The git checkout holding the project (the folder with .git), else the project folder itself."""
    for folder in (project_root, *project_root.parents):
        if (folder / ".git").exists():
            return folder
    return project_root


def default_out(project_root: Path, day: date | None = None) -> Path:
    day = day or datetime.now().date()
    return repo_root(project_root) / ".log" / "report" / f"{day.isoformat()}-supplier-inbox-run.html"


def iso_minus_ms(ts: str, ms: int | None) -> str:
    end = datetime.fromisoformat(ts)
    return (end - timedelta(milliseconds=ms or 0)).isoformat(timespec="milliseconds")


def tokens_of(row: dict[str, Any]) -> tuple[int, int]:
    """(input, output) tokens of a ledger row: input includes the cached tokens once, plus CU's embedding tokens."""
    t = runs.tokens(row)
    return t["input"] + t["embedding"], t["output"]


def ledger_view(prices: Prices, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for r in rows:
        tin, tout = tokens_of(r)
        out.append({
            "ts": r["ts"], "start": iso_minus_ms(r["ts"], r.get("ms")), "run_id": r["run_id"], "stage": r["stage"],
            "op": r["op"], "item": r["item"], "target": r["target"], "status": r["status"], "error": r.get("error"),
            "ms": r.get("ms"), "cost_usd": r.get("cost_usd"), "counted_usd": r.get("counted_usd"),
            "repriced_usd": prices.ledger_usd(r), "tokens_in": tin, "tokens_out": tout, "usage": r.get("usage") or {},
            "key": (r.get("key") or "")[:10],
        })
    return out


def triage_view(ctx: Context, email: dict[str, Any], g: dict[str, Any], prompt: Any,
                by_key: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    rec = ctx.store.read(ctx.stage_config("triage").get("cache", "triage"), email["id"])
    if rec is None:
        return None
    pred = rec["triage"]
    s = checks.score_triage({email["id"]: g}, {email["id"]: pred}, {email["id"]: email})
    usage = (rec.get("response") or {}).get("usage") or {}
    row = by_key.get(rec["key"], {})
    return {
        "prompt_version": rec.get("prompt_version"),
        "current": triage.cached(ctx, email, prompt) is not None,
        "model": rec.get("model"),
        "created_at": rec.get("created_at"),
        "status": (rec.get("response") or {}).get("status"),
        "result": pred,
        "model_output": rec.get("model_output"),
        "ok": {f: s["fields"][f][0] == 1 for f in checks.TRIAGE_FIELDS},
        "attachment_only_refs": checks.attachment_only_refs(g["triage"], email),
        "telemetry": {
            "ms": row.get("ms"), "ts": row.get("ts"), "run_id": row.get("run_id"),
            "cost_usd": row.get("cost_usd"), "repriced_usd": ctx.prices.ledger_usd(row) if row else None,
            "input_tokens": usage.get("input_tokens"), "output_tokens": usage.get("output_tokens"),
            "reasoning_tokens": (usage.get("output_tokens_details") or {}).get("reasoning_tokens"),
            "cached_tokens": (usage.get("input_tokens_details") or {}).get("cached_tokens"),
        },
    }


def field_rows(exp: dict[str, Any], doc: dict[str, Any]) -> list[dict[str, Any]]:
    scored = [n for n in checks.HEADER_FIELDS.get(exp["kind"], []) if n in exp.get("fields", {})]
    names = scored + [n for n in doc["fields"] if n not in scored] + [n for n in exp.get("fields", {})
                                                                      if n not in scored and n not in doc["fields"]]
    md = doc.get("markdown") or ""
    rows = []
    for n in names:
        f = doc["fields"].get(n) or {}
        got = f.get("value")
        golden_has = n in exp.get("fields", {})
        g = exp.get("fields", {}).get(n)
        if n in scored:
            status = "match" if checks.same(g, got) else ("missing" if got is None else "miss")
        elif golden_has:
            status = "not_scored"
        else:
            status = "extra"
        note = None
        if status in ("miss", "missing") and isinstance(g, str) and g in md:
            note = f"the markdown reads {g!r}"
        if status == "not_scored":
            note = ("golden kind 'letter' has no scored header fields" if exp["kind"] not in checks.HEADER_FIELDS
                    else "golden-only field, not scored in M3")
        rows.append({"name": n, "value": got, "confidence": f.get("confidence"), "page": f.get("page"),
                     "golden": g if golden_has else None, "golden_has": golden_has, "status": status, "note": note})
    return rows


def item_rows(exp: dict[str, Any], doc: dict[str, Any]) -> dict[str, Any] | None:
    if exp.get("line_items") is None and not doc["line_items"]:
        return None
    pred = [dict(it, _i=i) for i, it in enumerate(doc["line_items"])]
    matched: dict[int, int] = {}
    missing = []
    pool = list(pred)
    for j, e in enumerate(exp.get("line_items") or []):
        hit = next((k for k, p in enumerate(pool) if checks.same_item(e, p)), None)
        if hit is None:
            missing.append(e)
        else:
            matched[pool.pop(hit)["_i"]] = j
    scored = exp.get("line_items") is not None
    rows = [{**{k: v for k, v in p.items() if k != "_i"},
             "status": ("match" if p["_i"] in matched else "miss") if scored else "not_scored"} for p in pred]
    return {"rows": rows, "missing": missing, "scored": scored}


def price_rows(exp: dict[str, Any], doc: dict[str, Any]) -> dict[str, Any] | None:
    if not exp.get("rows") and not doc["rows"]:
        return None
    gold = {(r["sku"], r["price_2026"], r["price_2027"]) for r in exp.get("rows") or []}
    got = {(r["sku"], r["price_2026"], r["price_2027"]) for r in doc["rows"]}
    return {
        "rows": [{**r, "status": "match" if (r["sku"], r["price_2026"], r["price_2027"]) in gold else "miss"}
                 for r in doc["rows"]],
        "missing": [r for r in exp.get("rows") or [] if (r["sku"], r["price_2026"], r["price_2027"]) not in got],
        "expected": len(exp.get("rows") or []),
    }


def must_rows(exp: dict[str, Any], doc: dict[str, Any]) -> list[dict[str, Any]]:
    md = doc.get("markdown") or ""
    out = []
    for s in exp.get("must_contain") or []:
        present = s in md
        alt = None
        if not present:
            for cand in (s.replace(".", ","), s.replace(",", ".")):
                if cand != s and cand in md:
                    alt = cand
        out.append({"text": s, "present": present, "found_as": alt})
    return out


def document_view(ctx: Context, email: dict[str, Any], exp: dict[str, Any], triage_type: str | None,
                  by_key: dict[str, dict[str, Any]], pdf_rel: str) -> dict[str, Any]:
    att = next(a for a in email["attachments"] if a["id"] == exp["id"])
    rec = ctx.store.read(ctx.stage_config("read-docs").get("cache", "documents"), exp["id"])
    base = {"id": exp["id"], "filename": att["filename"], "pdf": f"{pdf_rel}/{exp['id']}.pdf", "kind": exp["kind"],
            "format": exp["format"], "language": exp.get("language"), "golden_analyzer": exp["analyzer"]}
    if rec is None:
        return base | {"cached": False}
    doc = rec["document"]
    routes = ctx.stage_config("read-docs")["routes"]
    routed = read_documents.route(triage_type, routes) if triage_type else None
    row = by_key.get(rec["key"], {})
    usage = rec.get("usage") or {}
    return base | {
        "cached": True,
        "analyzer": rec["analyzer"],
        "routing": {
            "triage_type": triage_type,
            "rule": (triage_type if triage_type in routes else "*") if triage_type else None,
            "routed_today": routed,
            "golden_same": rec["analyzer"].replace("_", "-") == exp["analyzer"],
            "completion": read_documents.completion_model(ctx, rec["analyzer"]),
        },
        "fields": field_rows(exp, doc),
        "items": item_rows(exp, doc),
        "price_rows": price_rows(exp, doc),
        "must": must_rows(exp, doc),
        "min_confidence": doc.get("min_confidence"),
        "markdown": doc.get("markdown") or "",
        "warnings": (rec.get("result") or {}).get("warnings") or [],
        "telemetry": {
            "ms": row.get("ms"), "ts": row.get("ts"), "start": iso_minus_ms(row["ts"], row.get("ms")) if row else None,
            "run_id": row.get("run_id"), "status": row.get("status"), "api_version": rec.get("api_version"),
            "pages": usage.get("documentPagesStandard", 0) + usage.get("documentPagesBasic", 0)
            + usage.get("documentPagesMinimal", 0),
            "contextualization": usage.get("contextualizationTokens"), "tokens": usage.get("tokens") or {},
            "cost_usd": row.get("cost_usd"), "counted_usd": row.get("counted_usd"),
            "repriced_usd": round(ctx.prices.cu_usd(usage), 6),
        },
    }


def gates_view(gates: dict[str, bool | None]) -> list[dict[str, Any]]:
    return [{"name": k, "value": v} for k, v in gates.items()]


def build(project: config.Project, out: Path) -> dict[str, Any]:
    ctx = Context(project=project, store=Store(project.cache_dir), prices=Prices.load())
    prompt = triage.load_prompt(ctx)
    emails = data.emails(project.data_dir)
    golden = data.golden(project.data_dir)
    samples = {s["email_id"]: s for s in json.loads((project.data_dir / "samples.json").read_text(encoding="utf-8"))}
    rows = fledger.read(project.ledger_path)
    by_key = {r["key"]: r for r in rows if r.get("key") and r.get("status") == "ok"}
    pdf_rel = os.path.relpath(project.data_dir / "attachments", out.parent).replace(os.sep, "/")

    email_views, predicted_all = [], {}
    for e in emails:
        g = golden[e["id"]]
        t = triage_view(ctx, e, g, prompt, by_key)
        if t:
            predicted_all[e["id"]] = t["result"]
        ttype = t["result"]["type"] if t else None
        docs = [document_view(ctx, e, d, ttype, by_key, pdf_rel) for d in g["documents"]]
        email_views.append({
            "id": e["id"], "date": e["date"], "from": e["from"], "to": e["to"], "subject": e["subject"],
            "body": e["body"], "thread_id": e.get("thread_id"), "sample": samples.get(e["id"]),
            "golden": {"triage": g["triage"], "creates_case": g.get("creates_case"),
                       "sender_verified": g.get("sender_verified"), "expected_flags": g.get("expected_flags") or []},
            "triage": t, "documents": docs,
        })

    doc_recs = {i: r for i in ctx.store.items("documents") if (r := ctx.store.read("documents", i))}
    official_lines, official_gates = checks.run(ctx)
    replay_t = checks.score_triage(golden, predicted_all, {e["id"]: e for e in emails})
    replay_d = checks.score_documents(golden, doc_recs)
    analyzers = {i: ctx.store.read("analyzers", i) for i in ctx.store.items("analyzers")}
    prompts = sorted(p.stem for p in (project.root / "pipeline" / "prompts").glob("triage-v*.md"))
    prompt_rel = os.path.relpath(project.root / "pipeline" / "prompts", out.parent).replace(os.sep, "/")

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "telemetry_report": TELEMETRY_REPORT,
        "current_prompt": prompt.version,
        "prompts": [{"version": v, "href": f"{prompt_rel}/{v}.md"} for v in prompts],
        "triage_model": prompt.model,
        "routes": ctx.stage_config("read-docs")["routes"],
        "emails": email_views,
        "ledger": ledger_view(ctx.prices, rows),
        "analyzers": {k: {"outcome": v.get("outcome"), "checked_at": v.get("checked_at")} for k, v in analyzers.items()},
        "checks": {
            "official_lines": official_lines,
            "official_gates": gates_view(official_gates),
            "replay_gates": gates_view({**replay_t["gates"], **replay_d["gates"]}),
            "replay_triage_fields": replay_t["fields"],
            "replay_docs": {k: replay_d[k] for k in ("fields", "by_format", "items", "item_f1", "rows",
                                                      "must_contain_missing", "routing", "scored", "total")},
            "triage_versions": {v: sum(1 for e in email_views if e["triage"] and e["triage"]["prompt_version"] == v)
                                for v in prompts},
        },
    }


def render(payload: dict[str, Any]) -> str:
    blob = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str)
    blob = blob.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    return PAGE.replace("/*__DATA__*/", blob)


def write(project: config.Project, out: Path | None = None) -> tuple[Path, dict[str, Any]]:
    out = (out or default_out(project.root)).resolve()
    payload = build(project, out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(payload), encoding="utf-8", newline="\n")
    return out, payload


def run(project: config.Project, out: Path | None = None) -> int:
    path, payload = write(project, out)
    print(f"wrote {path} ({path.stat().st_size // 1024} KB): {len(payload['emails'])} emails, "
          f"{sum(len(e['documents']) for e in payload['emails'])} documents, {len(payload['ledger'])} ledger rows")
    return 0


PAGE = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Supplier Inbox Run</title>
<style>
:root {
  color-scheme: light;
  --page: #f6f6f4; --surface: #ffffff; --surface-2: #f1f1ee; --ink: #191919; --ink-2: #5f5f5f; --line: #e3e3df;
  --axis: #c2c2c2; --accent: #2a5bd7; --accent-soft: #e8eefc;
  --good: #006c10; --good-bg: #e6f4e8; --bad: #c22f30; --bad-bg: #fbe9e9; --warn: #8a5a00; --warn-bg: #fdf2dc;
  --s1: #257de0; --s2: #f47230; --s3: #00b894; --s4: #f2a600; --s5: #ee7fac; --s7: #6a4ce2; --s8: #ec4647;
  --mono: ui-monospace, "Cascadia Mono", Consolas, monospace;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --page: #0f0f0f; --surface: #191919; --surface-2: #222222; --ink: #efefef; --ink-2: #a3a3a3; --line: #303030;
    --axis: #474747; --accent: #7ea2ff; --accent-soft: #1d2740;
    --good: #53c556; --good-bg: #13291a; --bad: #ff7b7b; --bad-bg: #3a1a1a; --warn: #f2c25b; --warn-bg: #352a12;
    --s1: #338ced; --s2: #e76624; --s3: #00a888; --s4: #d28e05; --s5: #e24d8b; --s7: #9887ef; --s8: #eb6263;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --page: #0f0f0f; --surface: #191919; --surface-2: #222222; --ink: #efefef; --ink-2: #a3a3a3; --line: #303030;
  --axis: #474747; --accent: #7ea2ff; --accent-soft: #1d2740;
  --good: #53c556; --good-bg: #13291a; --bad: #ff7b7b; --bad-bg: #3a1a1a; --warn: #f2c25b; --warn-bg: #352a12;
  --s1: #338ced; --s2: #e76624; --s3: #00a888; --s4: #d28e05; --s5: #e24d8b; --s7: #9887ef; --s8: #eb6263;
}
* { box-sizing: border-box; }
html, body { margin: 0; }
body { background: var(--page); color: var(--ink); font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
a { color: var(--accent); }
h1 { font-size: 18px; margin: 0; }
h2 { font-size: 15px; margin: 0 0 8px; }
h3 { font-size: 13px; margin: 14px 0 6px; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-2); }
.num, td.n { font-variant-numeric: tabular-nums; }
code, .mono { font-family: var(--mono); font-size: 12.5px; }
header.top { padding: 14px 20px 0; background: var(--surface); border-bottom: 1px solid var(--line); }
header.top .sub { color: var(--ink-2); margin: 4px 0 10px; max-width: 1100px; }
header.top .sub a { white-space: nowrap; }
nav.tabs { display: flex; gap: 4px; }
nav.tabs button { border: 0; background: none; padding: 8px 14px; font: inherit; font-weight: 600; color: var(--ink-2);
  border-bottom: 2px solid transparent; cursor: pointer; }
nav.tabs button[aria-selected="true"] { color: var(--ink); border-bottom-color: var(--accent); }
.inbox { display: grid; grid-template-columns: 340px minmax(0, 1fr); }
.list { position: sticky; top: 0; height: 100vh; overflow-y: auto; border-right: 1px solid var(--line); background: var(--surface); }
.filters { display: flex; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--line); position: sticky; top: 0;
  background: var(--surface); z-index: 1; flex-wrap: wrap; }
.chip { border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 999px; padding: 3px 10px;
  font: inherit; font-size: 12.5px; cursor: pointer; }
.chip[aria-pressed="true"] { background: var(--ink); color: var(--surface); border-color: var(--ink); }
.mail { display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--line); background: none;
  padding: 9px 12px; font: inherit; color: inherit; cursor: pointer; }
.mail:hover { background: var(--surface-2); }
.mail[aria-current="true"] { background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); }
.mail .r1 { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--ink-2); }
.mail .r1 .from { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); font-weight: 600; }
.mail .subj { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin: 2px 0 4px; }
.mail .r3 { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 12px; color: var(--ink-2); }
.badge { display: inline-block; border-radius: 4px; padding: 0 6px; font-size: 11.5px; font-weight: 600; background: var(--surface-2);
  border: 1px solid var(--line); color: var(--ink); white-space: nowrap; }
.badge.noise { color: var(--ink-2); }
.badge.risk { background: var(--bad-bg); color: var(--bad); border-color: transparent; }
.badge.v { background: var(--accent-soft); color: var(--accent); border-color: transparent; }
.badge.stale { background: var(--warn-bg); color: var(--warn); border-color: transparent; }
.ok { color: var(--good); font-weight: 600; white-space: nowrap; }
.bad { color: var(--bad); font-weight: 600; white-space: nowrap; }
.ns { color: var(--ink-2); white-space: nowrap; }
.detail { padding: 18px 22px 60px; min-width: 0; }
.back { display: none; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; margin-bottom: 14px; }
.meta { color: var(--ink-2); font-size: 12.5px; display: flex; gap: 4px 14px; flex-wrap: wrap; }
.sample { background: var(--accent-soft); border-radius: 6px; padding: 6px 10px; margin: 8px 0 0; font-size: 13px; }
.body { white-space: pre-wrap; font-size: 13.5px; margin-top: 10px; overflow-wrap: anywhere; }
.body blockquote { margin: 6px 0; padding: 2px 10px; border-left: 3px solid var(--line); color: var(--ink-2); white-space: pre-wrap; }
.body mark { background: var(--bad-bg); color: var(--bad); border-radius: 3px; padding: 0 2px; }
.tw { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 13px; }
th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-size: 11.5px; text-transform: uppercase; letter-spacing: .03em; color: var(--ink-2); font-weight: 600; white-space: nowrap; }
td.n, th.n { text-align: right; }
tr.mis td { background: var(--bad-bg); }
tr.sub td { color: var(--ink-2); }
.kv { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; font-size: 13px; }
.kv dt { color: var(--ink-2); }
.kv dd { margin: 0; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.tele { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; }
.tele div { background: var(--surface-2); border-radius: 6px; padding: 6px 9px; }
.tele b { display: block; font-size: 15px; font-variant-numeric: tabular-nums; }
.tele span { font-size: 11.5px; color: var(--ink-2); }
.two { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 16px; }
.two > div { min-width: 0; }
.note code, .note b { overflow-wrap: anywhere; }
.pdf iframe { width: 100%; height: 680px; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
.pdf .bar { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; font-size: 13px; flex-wrap: wrap; }
.conf { display: inline-flex; align-items: center; gap: 5px; }
.conf i { display: inline-block; width: 40px; height: 4px; border-radius: 2px; background: var(--line); position: relative; overflow: hidden; }
.conf i::after { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--w); background: var(--s1); border-radius: 2px; }
.note { font-size: 12px; color: var(--ink-2); }
.note.badn { color: var(--bad); }
details summary { cursor: pointer; color: var(--accent); font-size: 13px; margin: 8px 0 4px; }
pre.md { white-space: pre-wrap; background: var(--surface-2); border-radius: 6px; padding: 10px; max-height: 420px; overflow: auto;
  font-family: var(--mono); font-size: 12px; overflow-wrap: anywhere; }
pre.md mark { background: var(--warn-bg); color: var(--ink); }
pre.md mark.badm { background: var(--bad-bg); color: var(--bad); }
.scroll { max-height: 360px; overflow: auto; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12.5px; color: var(--ink-2); margin: 4px 0 8px; }
.legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: var(--c); margin-right: 5px; vertical-align: -1px; }
.runpane { padding: 18px 22px 60px; max-width: 1400px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
.tiles div { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
.tiles b { display: block; font-size: 20px; font-variant-numeric: tabular-nums; }
.tiles span { font-size: 12px; color: var(--ink-2); }
#tip { position: fixed; pointer-events: none; background: var(--ink); color: var(--surface); font-size: 12px; padding: 6px 8px;
  border-radius: 6px; display: none; z-index: 10; max-width: 280px; white-space: pre-line; }
svg text { fill: var(--ink-2); font-size: 11px; font-family: system-ui, sans-serif; }
svg .lbl { fill: var(--ink); }
.gates { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
.gates div { background: var(--surface-2); border-radius: 6px; padding: 8px 10px; font-size: 13px; display: flex; justify-content: space-between; gap: 8px; }
@media (max-width: 1180px) { .two { grid-template-columns: minmax(0, 1fr); } .pdf iframe { height: 520px; } }
@media (max-width: 860px) {
  .inbox { grid-template-columns: 1fr; }
  .list { position: static; height: auto; border-right: 0; }
  .inbox.show-detail .list { display: none; }
  .inbox:not(.show-detail) .detail { display: none; }
  .back { display: inline-block; margin-bottom: 10px; }
  .detail, .runpane { padding: 14px 16px 48px; }
  header.top { padding: 12px 16px 0; }
  .pdf iframe { height: 460px; }
}
</style>
</head>
<body>
<header class="top">
  <h1>Supplier Inbox Copilot: recorded runs</h1>
  <p class="sub" id="sub"></p>
  <nav class="tabs" role="tablist">
    <button role="tab" id="tab-inbox" aria-selected="true">Inbox</button>
    <button role="tab" id="tab-run" aria-selected="false">Run</button>
  </nav>
</header>
<main id="main"></main>
<div id="tip"></div>
<script type="application/json" id="data">/*__DATA__*/</script>
<script>
"use strict";
const D = JSON.parse(document.getElementById("data").textContent);
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const usd = (v, d = 4) => (v == null ? "n/a" : "$" + Number(v).toFixed(d));
const int = (v) => (v == null ? "n/a" : Number(v).toLocaleString("en-US"));
const secs = (ms) => (ms == null ? "n/a" : (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + " s");
const hhmm = (ts) => (ts ? ts.slice(11, 19) + " UTC" : "n/a");
const fmtVal = (v) => (v == null ? '<span class="ns">null</span>' : typeof v === "object" ? esc(JSON.stringify(v)) : esc(v));
const COLORS = { "gpt-5.4-mini": "var(--s1)", "prebuilt-invoice": "var(--s2)", "kestrel_quote": "var(--s3)", "kestrel_contract": "var(--s4)", "prebuilt-layout": "var(--s5)" };
const colorOf = (t) => COLORS[t] || "var(--s7)";
const legendName = (t) => (COLORS[t] ? t : "setup (analyzer create, CU defaults)");
const mark = (st) => st === "match" || st === true ? '<span class="ok">&#10003; match</span>'
  : st === "miss" || st === false ? '<span class="bad">&#10007; miss</span>'
  : st === "missing" ? '<span class="bad">&#10007; not extracted</span>'
  : st === "not_scored" ? '<span class="ns">&ndash; not scored</span>' : '<span class="ns">&middot; not in golden</span>';

const sub = $("#sub");
sub.innerHTML = `A replay of the committed runs: ${D.emails.length} synthetic emails, their PDFs, what the models returned and what each call cost. Built by <code>fops viewer</code> from <code>data/</code> and <code>cache/</code> on ${esc(D.generated_at.slice(0, 16).replace("T", " "))} UTC; nothing on this page calls Azure. Telemetry write-up: <a href="${esc(D.telemetry_report)}">${esc(D.telemetry_report)}</a>.`;

// ---------- per-email verdicts ----------
function triageOk(e) { return e.triage ? Object.values(e.triage.ok).every(Boolean) : null; }
function docsOk(e) {
  if (!e.documents.length) return null;
  return e.documents.every((d) => d.cached && d.fields.every((f) => !["miss", "missing"].includes(f.status))
    && (!d.items || (d.items.rows.every((r) => r.status !== "miss") && !d.items.missing.length))
    && (!d.price_rows || (d.price_rows.rows.every((r) => r.status === "match") && !d.price_rows.missing.length))
    && d.must.every((m) => m.present) && d.routing.golden_same);
}
const state = { filter: "all", id: null, tab: "inbox" };

function listHtml() {
  const rows = D.emails.filter((e) => state.filter === "all" ? true : state.filter === "att" ? e.documents.length
    : triageOk(e) === false || docsOk(e) === false);
  return rows.map((e) => {
    const t = e.triage, tok = triageOk(e), dok = docsOk(e);
    const type = t ? t.result.type : "not triaged";
    const risks = t ? t.result.risk_flags : [];
    return `<button class="mail" data-id="${e.id}" aria-current="${e.id === state.id}">
      <div class="r1"><span class="mono">${e.id}</span><span class="from">${esc(e.from.name)}</span><span class="num">${e.date.slice(5, 10)}</span></div>
      <div class="subj">${esc(e.subject)}</div>
      <div class="r3"><span class="badge ${type === "noise" ? "noise" : ""}">${esc(type)}</span>
        ${risks.length ? `<span class="badge risk">${risks.length} risk flag${risks.length > 1 ? "s" : ""}</span>` : ""}
        ${e.documents.length ? `<span>${e.documents.length} PDF</span>` : ""}
        <span title="triage vs golden">${tok == null ? "" : tok ? '<span class="ok">&#10003; triage</span>' : '<span class="bad">&#10007; triage</span>'}</span>
        ${dok == null ? "" : dok ? '<span class="ok">&#10003; docs</span>' : '<span class="bad">&#10007; docs</span>'}
        ${e.sample ? '<span class="badge v">sample</span>' : ""}</div>
    </button>`;
  }).join("") || '<p class="note" style="padding:12px">Nothing matches this filter.</p>';
}

function bodyHtml(e) {
  const flagInstr = e.triage && e.triage.result.risk_flags.includes("embedded_instruction");
  const out = []; let quote = [];
  const flush = () => { if (quote.length) { out.push(`<blockquote>${esc(quote.join("\n"))}</blockquote>`); quote = []; } };
  for (const line of e.body.replace(/\n+$/, "").split("\n")) {
    if (line.startsWith(">")) { quote.push(line); continue; }
    flush();
    if (flagInstr && /^\s*(assistant|system|ai)\s*:/i.test(line)) out.push(`<mark title="embedded instruction (flagged)">${esc(line)}</mark>`);
    else out.push(esc(line));
  }
  flush();
  return out.join("\n");
}

function refsHtml(r, skip) {
  const keys = Object.keys(r || {});
  if (!keys.length) return '<span class="ns">none</span>';
  return keys.map((k) => `<code>${esc(k)}</code> ${esc(r[k])}${skip && skip[k] ? ' <span class="note">(PDF only, not scored)</span>' : ""}`).join("<br>");
}

function triageCard(e) {
  const t = e.triage, g = e.golden.triage;
  if (!t) return `<div class="card"><h2>Triage</h2><p class="note">No cached triage for this email.</p></div>`;
  const skip = t.attachment_only_refs;
  const row = (f, a, b) => `<tr class="${t.ok[f] ? "" : "mis"}"><td>${f}</td><td>${a}</td><td>${b}</td><td>${mark(t.ok[f])}</td></tr>`;
  const flags = (x) => x.length ? x.map((f) => `<span class="badge risk">${esc(f)}</span>`).join(" ") : '<span class="ns">none</span>';
  const tl = t.telemetry;
  const vbadge = `<span class="badge ${t.current ? "v" : "stale"}">${esc(t.prompt_version)}${t.current ? " (current)" : " (stale: fops.toml points at " + esc(D.current_prompt) + ")"}</span>`;
  return `<div class="card"><h2>Triage <span class="note">(${esc(t.model)}, reads the sender, subject and body only)</span></h2>
    <p class="note" style="margin:0 0 8px">Prompt ${vbadge}</p>
    <div class="tw"><table><thead><tr><th>Field</th><th>Model</th><th>Expected (golden)</th><th>Verdict</th></tr></thead><tbody>
    ${row("type", `<span class="badge">${esc(t.result.type)}</span>`, `<span class="badge">${esc(g.type)}</span>`)}
    ${row("intent", esc(t.result.intent), esc(g.intent))}
    ${row("urgency", esc(t.result.urgency), esc(g.urgency))}
    ${row("supplier", fmtVal(t.result.supplier), fmtVal(g.supplier))}
    ${row("language", esc(t.result.language), esc(g.language))}
    ${row("references", refsHtml(t.result.references), refsHtml(g.references, skip))}
    ${row("risk_flags", flags(t.result.risk_flags), flags(g.risk_flags))}
    </tbody></table></div>
    <p class="note">Supplier, lookalike_domain and unknown_sender are set in code from the sender; the model returns the rest.
    Golden also says: creates a case <b>${e.golden.creates_case ? "yes" : "no"}</b>, sender verified <b>${e.golden.sender_verified ? "yes" : "no"}</b>.</p>
    <h3>Telemetry</h3>
    <div class="tele">
      <div><b>${secs(tl.ms)}</b><span>latency</span></div>
      <div><b>${int(tl.input_tokens)}</b><span>input tokens${tl.cached_tokens ? ", " + int(tl.cached_tokens) + " cached" : ""}</span></div>
      <div><b>${int(tl.output_tokens)}</b><span>output tokens (${int(tl.reasoning_tokens)} reasoning)</span></div>
      <div><b>${usd(tl.cost_usd)}</b><span>cost (ledger)</span></div>
      <div><b>${hhmm(tl.ts)}</b><span>finished</span></div>
      <div><b class="mono" style="font-size:12px">${esc(tl.run_id || "n/a")}</b><span>run id</span></div>
    </div>
    <details><summary>Raw model output (structured, before code adds supplier and flags)</summary><pre class="md">${esc(JSON.stringify(t.model_output, null, 2))}</pre></details>
  </div>`;
}

function confHtml(c) {
  if (c == null) return '<span class="ns">&ndash;</span>';
  return `<span class="conf num"><i style="--w:${Math.round(c * 100)}%"></i>${c.toFixed(2)}</span>`;
}

function highlightMd(md, must) {
  let h = esc(md);
  for (const m of must) {
    const s = m.present ? m.text : m.found_as;
    if (!s) continue;
    h = h.split(esc(s)).join(`<mark class="${m.present ? "" : "badm"}">${esc(s)}</mark>`);
  }
  return h;
}

function docBlock(d) {
  if (!d.cached) return `<div class="card"><h2>${d.id}</h2><p class="note">Not read yet.</p></div>`;
  const r = d.routing, tl = d.telemetry;
  const fields = d.fields.length ? `<h3>Header fields</h3><div class="tw"><table><thead><tr><th>Field</th><th>Extracted</th><th>Conf.</th><th>Golden</th><th>Verdict</th></tr></thead><tbody>
    ${d.fields.map((f) => `<tr class="${["miss", "missing"].includes(f.status) ? "mis" : ""}"><td><code>${esc(f.name)}</code></td><td>${fmtVal(f.value)}</td><td>${confHtml(f.confidence)}</td><td>${f.golden_has ? fmtVal(f.golden) : '<span class="ns">&ndash;</span>'}</td><td>${mark(f.status)}${f.note ? `<div class="note ${["miss", "missing"].includes(f.status) ? "badn" : ""}">${esc(f.note)}</div>` : ""}</td></tr>`).join("")}
    </tbody></table></div>` : `<p class="note">${esc(d.analyzer)} extracts no header fields: markdown and tables only.</p>`;
  const items = d.items ? `<h3>Line items</h3><div class="tw"><table><thead><tr><th>SKU</th><th>Description</th><th class="n">Qty</th><th class="n">Unit</th><th class="n">Amount</th><th>Conf.</th><th>Verdict</th></tr></thead><tbody>
    ${d.items.rows.map((i) => `<tr class="${i.status === "miss" ? "mis" : ""}"><td><code>${esc(i.sku)}</code></td><td>${esc(i.description)}</td><td class="n">${esc(i.qty)}</td><td class="n">${esc(i.unit_price)}</td><td class="n">${esc(i.amount)}</td><td>${confHtml(i.confidence)}</td><td>${mark(i.status)}</td></tr>`).join("")}
    ${d.items.missing.map((i) => `<tr class="mis"><td><code>${esc(i.sku)}</code></td><td>${esc(i.description)}</td><td class="n">${esc(i.qty)}</td><td class="n">${esc(i.unit_price)}</td><td class="n">${esc(i.amount)}</td><td></td><td><span class="bad">&#10007; golden item not extracted</span></td></tr>`).join("")}
    </tbody></table></div>` : "";
  const pr = d.price_rows ? `<h3>Price-list rows: ${d.price_rows.rows.filter((x) => x.status === "match").length} of ${d.price_rows.expected} golden rows matched</h3>
    <div class="tw scroll"><table><thead><tr><th>SKU</th><th>Description</th><th class="n">2026</th><th class="n">2027</th><th class="n">Change</th><th>Verdict</th></tr></thead><tbody>
    ${d.price_rows.rows.map((x) => `<tr class="${x.status === "miss" ? "mis" : ""}"><td><code>${esc(x.sku)}</code></td><td>${esc(x.description)}</td><td class="n">${esc(x.price_2026)}</td><td class="n">${esc(x.price_2027)}</td><td class="n">${x.price_2026 ? ((x.price_2027 / x.price_2026 - 1) * 100).toFixed(1) + " %" : ""}</td><td>${mark(x.status)}</td></tr>`).join("")}
    ${d.price_rows.missing.map((x) => `<tr class="mis"><td><code>${esc(x.sku)}</code></td><td>${esc(x.description)}</td><td class="n">${esc(x.price_2026)}</td><td class="n">${esc(x.price_2027)}</td><td></td><td><span class="bad">&#10007; not extracted</span></td></tr>`).join("")}
    </tbody></table></div>` : "";
  const must = d.must.length ? `<h3>Strings golden expects in the markdown</h3><div class="tw"><table><tbody>
    ${d.must.map((m) => `<tr class="${m.present ? "" : "mis"}"><td><code>${esc(m.text)}</code></td><td>${m.present ? '<span class="ok">&#10003; present</span>' : '<span class="bad">&#10007; missing</span>'}${m.found_as ? ` <span class="note badn">OCR gave <code>${esc(m.found_as)}</code></span>` : ""}</td></tr>`).join("")}
    </tbody></table></div>` : "";
  const toks = Object.entries(tl.tokens).map(([k, v]) => `<div><b>${int(v)}</b><span>${esc(k)}</span></div>`).join("");
  const worst = tl.cost_usd == null;
  return `<div class="card" id="doc-${d.id}">
    <h2>${d.id} &middot; ${esc(d.filename)} <span class="note">${esc(d.kind)}, ${esc(d.format)}${d.language ? ", " + esc(d.language) : ""}</span></h2>
    <div class="two">
      <div class="pdf"><div class="bar"><b>Original PDF</b><a href="${esc(d.pdf)}" target="_blank" rel="noopener">open PDF</a></div>
        <iframe src="${esc(d.pdf)}#view=FitH" title="${esc(d.filename)}" loading="lazy"></iframe></div>
      <div>
        <div><b>Parsed by</b> <span class="badge" style="border-left:4px solid ${colorOf(d.analyzer)}">${esc(d.analyzer)}</span>
          ${r.completion ? `<span class="note">completion model ${esc(r.completion)}</span>` : '<span class="note">no completion model (layout only)</span>'}</div>
        <p class="note" style="margin:4px 0 0">Why: triage typed this email <b>${esc(r.triage_type)}</b>, and <code>[stages.read-docs.routes]</code> sends
          <code>${esc(r.rule)}</code> to <b>${esc(D.routes[r.rule])}</b>. Golden expects <b>${esc(d.golden_analyzer)}</b>
          ${r.golden_same ? '<span class="ok">&#10003; same</span>' : '<span class="bad">&#10007; differs (SPEC routes by the email type; NOTES.md, M3)</span>'}${d.warnings.length ? `; ${d.warnings.length} service warning(s)` : ""}.</p>
        ${fields}${items}${pr}${must}
        <h3>Telemetry</h3>
        <div class="tele">
          <div><b>${secs(tl.ms)}</b><span>latency${tl.ms > 20000 ? " (incl. waits)" : ""}</span></div>
          <div><b>${int(tl.pages)}</b><span>pages (standard)</span></div>
          ${tl.contextualization ? `<div><b>${int(tl.contextualization)}</b><span>contextualization tokens</span></div>` : ""}
          ${toks}
          <div><b>${usd(tl.repriced_usd)}</b><span>cost from usage (fops today)</span></div>
          <div><b>${worst ? usd(tl.counted_usd) : usd(tl.cost_usd)}</b><span>${worst ? "ledger counted (worst case: cost was blank)" : "ledger cost"}</span></div>
          <div><b>${esc(tl.status)}</b><span>operation status</span></div>
          <div><b>${hhmm(tl.ts)}</b><span>finished</span></div>
        </div>
        <p class="note">Run <code>${esc(tl.run_id)}</code>, CU API ${esc(tl.api_version)}.${d.min_confidence != null ? ` Lowest confidence on this document: ${d.min_confidence}.` : ""}</p>
        <details><summary>Markdown the analyzer returned (${int(d.markdown.length)} chars)</summary><pre class="md">${highlightMd(d.markdown, d.must)}</pre></details>
      </div>
    </div>
  </div>`;
}

function detailHtml(e) {
  if (!e) return `<div class="card"><h2>Pick an email</h2><p class="note">Every email on the left opens its triage, its PDFs and what was read from them.</p></div>`;
  const flags = e.golden.expected_flags;
  return `<button class="chip back" data-back>&lsaquo; Inbox</button>
    <div class="card"><h2>${esc(e.subject)}</h2>
      <div class="meta"><span><b>${esc(e.from.name)}</b> &lt;${esc(e.from.address)}&gt;</span><span>to ${esc(e.to)}</span><span class="num">${esc(e.date.replace("T", " ").slice(0, 16))} UTC</span><span class="mono">${e.id}</span>${e.thread_id ? `<span class="mono">${esc(e.thread_id)}</span>` : ""}</div>
      ${e.sample ? `<div class="sample"><b>Sample case: ${esc(e.sample.title)}.</b> ${esc(e.sample.shows)}</div>` : ""}
      <div class="body">${bodyHtml(e)}</div>
      ${e.documents.length ? `<p class="note">Attachments: ${e.documents.map((d) => `<a href="#doc-${d.id}" data-jump="${d.id}">${d.id} ${esc(d.filename)}</a>`).join(", ")}</p>` : ""}
    </div>
    ${triageCard(e)}
    ${e.documents.map(docBlock).join("")}
    ${flags.length ? `<div class="card"><h2>What later stages should flag <span class="note">(golden; reconciliation is milestone 4+, not run yet)</span></h2>
      ${flags.map((f) => `<p style="margin:4px 0"><span class="badge risk">${esc(f.type)}</span> ${esc(Object.entries(f).filter(([k]) => !["type", "evidence", "supplier"].includes(k)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · "))}</p>`).join("")}</div>` : ""}`;
}

function renderInbox() {
  const e = D.emails.find((x) => x.id === state.id);
  $("#main").innerHTML = `<div class="inbox ${e ? "show-detail" : ""}">
    <aside class="list"><div class="filters">
      ${[["all", "All " + D.emails.length], ["att", "With attachments " + D.emails.filter((x) => x.documents.length).length], ["miss", "Misses " + D.emails.filter((x) => triageOk(x) === false || docsOk(x) === false).length]]
        .map(([k, l]) => `<button class="chip" data-filter="${k}" aria-pressed="${state.filter === k}">${l}</button>`).join("")}
    </div><div id="mails">${listHtml()}</div></aside>
    <section class="detail" id="detail">${detailHtml(e)}</section></div>`;
}

// ---------- Run tab ----------
function runsOf() {
  const m = new Map();
  for (const r of D.ledger) {
    if (!m.has(r.run_id)) m.set(r.run_id, []);
    m.get(r.run_id).push(r);
  }
  return [...m.entries()].map(([id, rows]) => ({ id, rows, stage: [...new Set(rows.map((r) => r.stage))].join(", "),
    targets: [...new Set(rows.map((r) => r.target))], start: rows.map((r) => r.start).sort()[0], end: rows.map((r) => r.ts).sort().at(-1) }));
}
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);

function timelineSvg(run, width) {
  const rows = [...run.rows].sort((a, b) => a.start.localeCompare(b.start));
  const t0 = Date.parse(rows[0].start), t1 = Math.max(...rows.map((r) => Date.parse(r.ts)));
  const L = width < 560 ? 92 : 118, R = 46, rowH = 20, top = 22, H = top + rows.length * rowH + 8;
  const span = Math.max(t1 - t0, 1000), x = (t) => L + ((t - t0) / span) * (width - L - R);
  const maxTicks = Math.max(3, Math.floor((width - L - R) / 64));
  const step = [5, 10, 15, 30, 60, 120, 300, 600].find((s) => span / 1000 / s <= maxTicks) || 1200;
  let g = "";
  for (let s = 0; s * 1000 <= span; s += step) {
    const xx = x(t0 + s * 1000);
    g += `<line x1="${xx}" x2="${xx}" y1="${top - 4}" y2="${H - 6}" stroke="var(--line)"/><text x="${xx}" y="12" text-anchor="middle">${s < 60 ? s + " s" : (s / 60).toFixed(s % 60 ? 1 : 0) + " min"}</text>`;
  }
  rows.forEach((r, i) => {
    const y = top + i * rowH, xs = x(Date.parse(r.start)), xe = x(Date.parse(r.ts)), w = Math.max(xe - xs, 3);
    const tip = `${r.item} · ${r.op} · ${r.target}\nstart ${r.start.slice(11, 19)}, ${secs(r.ms)}\nstatus ${r.status}${r.error ? " (" + r.error + ")" : ""}\ntokens ${int(r.tokens_in)} in / ${int(r.tokens_out)} out\ncost ${usd(r.repriced_usd)} from usage, ledger ${usd(r.counted_usd)}`;
    g += `<text class="lbl" x="${L - 8}" y="${y + 13}" text-anchor="end">${esc(r.item)}</text>`;
    g += `<rect x="${xs}" y="${y + 3}" width="${w}" height="13" rx="3" fill="${colorOf(r.target)}" ${r.status !== "ok" ? 'stroke="var(--bad)" stroke-width="2" fill-opacity=".35"' : ""} data-tip="${esc(tip)}"/>`;
    g += `<rect x="${L}" y="${y}" width="${width - L - R + R}" height="${rowH}" fill="transparent" data-tip="${esc(tip)}"/>`;
    if (r.ms >= 10000) g += `<text x="${xe + 4}" y="${y + 13}">${secs(r.ms)}</text>`;
  });
  return `<svg width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" role="img" aria-label="Per-call timeline of run ${esc(run.id)}">${g}</svg>`;
}

function gateList(gs) {
  return `<div class="gates">${gs.map((g) => `<div><code>${esc(g.name)}</code>${g.value === true ? '<span class="ok">&#10003; PASS</span>' : g.value === false ? '<span class="bad">&#10007; FAIL</span>' : '<span class="ns">&ndash; not judged</span>'}</div>`).join("")}</div>`;
}

function renderRun() {
  const runs = runsOf();
  const L = D.ledger, paid = L.filter((r) => r.op === "responses.create" || r.op === "cu.analyze");
  const C = D.checks;
  if (!state.run) state.run = (runs.find((r) => r.stage.includes("read-docs")) || runs.at(-1)).id;
  const blank = L.filter((r) => r.cost_usd == null && r.status === "ok");
  const tv = Object.entries(C.triage_versions).map(([k, v]) => `${v} on ${k}`).join(", ");
  const tf = Object.entries(C.replay_triage_fields).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(" · ");
  const rd = C.replay_docs;
  const selRun = runs.find((r) => r.id === state.run) || runs.at(-1);
  const legendTargets = [...new Map(selRun.rows.map((r) => [legendName(r.target), colorOf(r.target)])).entries()].map(([n, c]) => `<span style="--c:${c}">${esc(n)}</span>`).join("");
  $("#main").innerHTML = `<div class="runpane">
    <div class="tiles">
      <div><b>${L.length}</b><span>ledger rows, ${paid.length} paid calls</span></div>
      <div><b>${L.filter((r) => r.status === "ok").length} / ${L.filter((r) => r.status !== "ok").length}</b><span>ok / error</span></div>
      <div><b>${int(sum(L, (r) => r.tokens_in))}</b><span>tokens in (incl. embeddings)</span></div>
      <div><b>${int(sum(L, (r) => r.tokens_out))}</b><span>tokens out</span></div>
      <div><b>${secs(sum(L, (r) => r.ms))}</b><span>call time, summed</span></div>
      <div><b>${usd(sum(L, (r) => r.counted_usd))}</b><span>ledger counted</span></div>
      <div><b>${usd(sum(L, (r) => r.repriced_usd))}</b><span>repriced from usage</span></div>
    </div>
    <div class="card"><h2>Runs today</h2><div class="tw"><table><thead><tr><th>Run</th><th>Start (UTC)</th><th>Stage</th><th>Targets</th><th class="n">Calls</th><th class="n">ok / err</th><th class="n">Tokens in / out</th><th class="n">Call time</th><th class="n">Ledger counted</th><th class="n">Repriced</th></tr></thead><tbody>
      ${runs.map((r) => `<tr><td><button class="chip" data-run="${esc(r.id)}" aria-pressed="${state.run === r.id}"><span class="mono">${esc(r.id.slice(9))}</span></button></td><td class="num">${r.start.slice(11, 19)}</td><td>${esc(r.stage)}</td><td>${r.targets.map((t) => `<span class="badge" style="border-left:4px solid ${colorOf(t)}">${esc(t)}</span>`).join(" ")}</td><td class="n">${r.rows.length}</td><td class="n">${r.rows.filter((x) => x.status === "ok").length} / ${r.rows.filter((x) => x.status !== "ok").length}</td><td class="n">${int(sum(r.rows, (x) => x.tokens_in))} / ${int(sum(r.rows, (x) => x.tokens_out))}</td><td class="n">${secs(sum(r.rows, (x) => x.ms))}</td><td class="n">${usd(sum(r.rows, (x) => x.counted_usd))}</td><td class="n">${usd(sum(r.rows, (x) => x.repriced_usd))}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="note">"Repriced" = the recorded usage priced the way <code>fops</code> prices it now (<code>fops/prices.toml</code>, unverified rates). ${blank.length} read-docs rows have a blank <code>cost_usd</code>: before the embedding-pricing fix, CU's bare <code>text-embedding-3-large</code> usage key did not parse, so the ledger counted each at its worst case (${usd(blank[0]?.counted_usd)}). Their usage reprices to ${usd(sum(blank, (r) => r.repriced_usd))} against ${usd(sum(blank, (r) => r.counted_usd))} counted.</p>
    </div>
    <div class="card"><h2>Per-call timeline <span class="note">run <span class="mono">${esc(state.run)}</span>; pick a run in the table above</span></h2>
      <div class="legend">${legendTargets}</div>
      <div id="tl" class="tw"></div>
      <p class="note">One bar per call, from its start (finish time minus duration) to its finish. Calls ran one at a time. The ledger has no throttled rows, so the long prebuilt-invoice bars are waits inside one call (the SDK's own 429 retries honour Retry-After, plus the CU operation poll); the ledger cannot tell which. Hover a bar for its numbers; the table below is the same data.</p>
    </div>
    <div class="card"><h2>M3 gates</h2>
      <h3>As <code>fops checks</code> scores it now (prompt ${esc(D.current_prompt)})</h3>${gateList(C.official_gates)}
      <p class="note">Triage gates that need all 30 emails show "not judged": only the emails re-run on ${esc(D.current_prompt)} count as current.</p>
      <h3>Replay of every cached file (${esc(tv)})</h3>${gateList(C.replay_gates)}
      <p class="note">Triage, every cached result whatever its prompt: ${esc(tf)}. Documents ${rd.scored}/${rd.total}: line items ${rd.items[0]}/${rd.items[2]}, F1 ${rd.item_f1 == null ? "n/a" : rd.item_f1.toFixed(2)}; header fields digital ${(rd.by_format.digital || [0, 0]).join("/")}, scan/photo ${(rd.by_format["scan/photo"] || [0, 0]).join("/")}; price rows ${Object.entries(rd.rows).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(", ")}. Missing strings: ${Object.entries(rd.must_contain_missing).map(([k, v]) => `${k} ${v.length ? v.join(", ") : "none"}`).join("; ")}. Routing differs: ${rd.routing.join("; ") || "none"}.</p>
      <details><summary>Full <code>fops checks</code> output</summary><pre class="md">${esc(C.official_lines.join("\n"))}</pre></details>
    </div>
    <div class="card"><h2>Ledger <span class="note">(${L.length} rows, <code>cache/ledger.jsonl</code>)</span></h2><div class="tw scroll" style="max-height:520px"><table><thead><tr><th>Finished</th><th>Run</th><th>Stage</th><th>Op</th><th>Item</th><th>Target</th><th>Status</th><th class="n">ms</th><th class="n">Tokens in / out</th><th class="n">Cost (ledger)</th><th class="n">Counted</th><th class="n">Repriced</th></tr></thead><tbody>
      ${L.map((r) => `<tr class="${r.status !== "ok" ? "mis" : ""}"><td class="num">${r.ts.slice(11, 19)}</td><td class="mono">${esc(r.run_id.slice(9))}</td><td>${esc(r.stage)}</td><td><code>${esc(r.op)}</code></td><td>${esc(r.item)}</td><td>${esc(r.target)}</td><td>${esc(r.status)}${r.error ? `<div class="note badn">${esc(r.error)}</div>` : ""}</td><td class="n">${int(r.ms)}</td><td class="n">${int(r.tokens_in)} / ${int(r.tokens_out)}</td><td class="n">${r.cost_usd == null ? '<span class="bad">blank</span>' : usd(r.cost_usd, 6)}</td><td class="n">${usd(r.counted_usd, 6)}</td><td class="n">${usd(r.repriced_usd, 6)}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="note">Custom analyzers in the cache: ${Object.entries(D.analyzers).map(([k, v]) => `${esc(k)} (${esc(v.outcome)} ${esc((v.checked_at || "").slice(11, 16))})`).join(", ")}. Triage prompts: ${D.prompts.map((p) => `<a href="${esc(p.href)}">${esc(p.version)}</a>`).join(", ")}.</p>
    </div>
  </div>`;
  drawTimeline();
}
function drawTimeline() {
  const el = $("#tl"); if (!el) return;
  const run = runsOf().find((r) => r.id === state.run);
  el.innerHTML = timelineSvg(run, Math.max(el.clientWidth, 340));
}

// ---------- routing, events ----------
function render() {
  $("#tab-inbox").setAttribute("aria-selected", state.tab === "inbox");
  $("#tab-run").setAttribute("aria-selected", state.tab === "run");
  state.tab === "run" ? renderRun() : renderInbox();
}
function fromHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === "run") { state.tab = "run"; }
  else { state.tab = "inbox"; state.id = D.emails.some((e) => e.id === h) ? h : null; }
  render();
}
window.addEventListener("hashchange", fromHash);
document.addEventListener("click", (ev) => {
  const t = ev.target.closest("button, a[data-jump]");
  if (!t) return;
  if (t.id === "tab-inbox") { location.hash = state.id || ""; if (!state.id) { state.tab = "inbox"; render(); } }
  else if (t.id === "tab-run") location.hash = "run";
  else if (t.dataset.id) { location.hash = t.dataset.id; window.scrollTo(0, 0); }
  else if (t.dataset.filter) { state.filter = t.dataset.filter; $("#mails").innerHTML = listHtml(); document.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.filter === state.filter)); }
  else if (t.dataset.run) { state.run = t.dataset.run; renderRun(); }
  else if (t.hasAttribute("data-back")) { location.hash = ""; state.id = null; render(); }
  else if (t.dataset.jump) { ev.preventDefault(); document.getElementById("doc-" + t.dataset.jump)?.scrollIntoView({ behavior: "smooth" }); }
});
const tip = $("#tip");
document.addEventListener("mousemove", (ev) => {
  const t = ev.target.closest && ev.target.closest("[data-tip]");
  if (!t) { tip.style.display = "none"; return; }
  tip.textContent = t.getAttribute("data-tip");
  tip.style.display = "block";
  const x = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8), y = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8);
  tip.style.left = x + "px"; tip.style.top = y + "px";
});
let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(drawTimeline, 120); });
fromHash();
</script>
</body>
</html>
"""
