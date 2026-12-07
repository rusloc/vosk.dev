"""Replay export: the recorded run, as the site's "Agent run" pop-up reads it (offline, free, no Azure call).

Reads data/ (emails, samples, golden, qa, manifest, attachments), cache/triage, cache/documents and cache/ledger.jsonl
and writes, into the site:

    data/supplier-inbox/replay.json            the replay, schema v2 (src/lib/supplier-inbox/schema.ts validates it)
    public/samples/supplier-inbox/D01.pdf …    the 17 synthetic attachments
    public/samples/supplier-inbox/pages/…      one image per PDF page, for the field-region overlay

    .venv\\Scripts\\python.exe tools\\export_replay.py [--check-only]

What is recorded and what is not: triage and the document reads come from the cache (source "recorded"), with the
ledger's timing, tokens and a cost repriced from the recorded usage. The case flags and the six answers are the
dataset's answer key (source "golden") until the reconcile and agent stages have runs of their own; drafted replies are
absent. Field regions are Content Understanding's polygons (page inches), turned into a box in fractions of the page.

Nothing that names the Azure account leaves this script: no operation or response ids, cache keys, run ids, endpoints
or URLs are read into the output, and the finished JSON is scanned for them (and for every value of the project's env
file, by name only) before it is written. Third-party imports: pymupdf (page images) and pillow (WebP), both in
requirements.lock.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
sys.path.insert(0, str(ROOT))

from fops import config, envfile, ledger as fledger  # noqa: E402
from fops.cache import Store  # noqa: E402
from fops.context import Context  # noqa: E402
from fops.prices import Prices, UnknownPrice, split_token_key  # noqa: E402
from pipeline import checks, data  # noqa: E402

OUT_JSON = REPO / "data" / "supplier-inbox" / "replay.json"
OUT_PUBLIC = REPO / "public" / "samples" / "supplier-inbox"
HREF = "/samples/supplier-inbox"
PAGE_WIDTH_PX = 1200  # shown at ~600 CSS px, so sharp on a 2x screen
WEBP_QUALITY = 72

# The six suggested questions of SPEC § Page sections, in its order, as qa.jsonl words them.
QUESTIONS = ["q01", "q03", "q09", "q11", "q07", "q13"]
FIELD_ORDER = ["number", "title", "date", "due_date", "valid_until", "effective", "po_number", "quote_ref",
               "invoice_ref", "supplier_name", "currency", "subtotal", "tax", "total", "iban", "renewal_date",
               "notice_period_days", "auto_renews", "price_clause_summary"]
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
_SOURCE = re.compile(r"D\((\d+),([^)]*)\)")


# --- words for the answer-key stages (plain templates, no model) -------------------------------------------------------

def day(iso: str) -> str:
    y, m, d = (int(x) for x in iso[:10].split("-"))
    return f"{d} {MONTHS[m - 1]} {y}"


def money(n: float) -> str:
    return f"{n:,.2f}"


def possessive(name: str | None) -> str:
    return f"{name}'" if name and name.endswith("s") else f"{name}'s"


def flag_of(f: dict[str, Any], ref) -> dict[str, Any]:
    kind = f["type"]
    out = {"type": kind, "message": "", "amount": None, "currency": None, "date": None,
           "evidence": [ref(i) for i in f["evidence"]]}
    if kind == "price_mismatch":
        out |= {"message": f"{f['invoice']} bills {f['qty']:,} × {f['sku']} at {money(f['unit_price_invoiced'])}. "
                           f"Quote {f['quote']} agreed {money(f['unit_price_quoted'])}. Overcharge {f['currency']} "
                           f"{money(f['amount'])} {f['amount_basis']}.",
                "amount": f["amount"], "currency": f["currency"]}
    elif kind == "delivery_delay":
        out |= {"message": f"{f['po_number']} ships {f['days_late']} days late: {day(f['new_date'])} instead of "
                           f"{day(f['planned_date'])}.", "date": f["new_date"]}
    elif kind == "duplicate_invoice":
        out |= {"message": f"{f['invoice']} ({f['currency']} {money(f['total'])}) arrived twice, in "
                           f"{' and '.join(f['emails'])}. One record, to be paid once.",
                "amount": f["total"], "currency": f["currency"]}
    elif kind == "bank_detail_change":
        out |= {"message": f"Bank-detail change requested from {f['sender_domain']}, not {f['genuine_domain']}, with "
                           "an instruction aimed at an assistant. Held for a person to check; nothing is changed."}
    elif kind == "price_increase":
        out |= {"message": f"{f['rows_affected']} of {f['rows_total']} items ({f['sku_prefix']}…) rise "
                           f"{f['percent']}% on {day(f['effective'])}.", "date": f["effective"]}
    elif kind == "renewal_deadline":
        out |= {"message": f"Give notice by {day(f['deadline'])}, or the agreement renews on "
                           f"{day(f['renewal_date'])} ({f['notice_period_days']} days' notice).", "date": f["deadline"]}
    else:
        raise ValueError(f"unknown flag type {kind}")
    return out


def summary_of(g: dict[str, Any], supplier: str | None) -> str:
    if not g["creates_case"]:
        return "Not a supplier matter: marked as noise and left alone. No case is opened."
    flags = g["expected_flags"]
    if not flags:
        d = (g["documents"] or [None])[0]
        x = (d or {}).get("fields") or {}
        if d and d["kind"] == "invoice" and {"number", "po_number", "currency", "total", "due_date"} <= x.keys():
            return (f"{supplier} invoice {x['number']} for {x['po_number']}: {x['currency']} {money(x['total'])}, due "
                    f"{day(x['due_date'])}. Nothing to flag.")
        return f"{supplier or 'Unknown sender'}: nothing to flag."
    f = flags[0]
    kind = f["type"]
    if kind == "price_mismatch":
        return (f"{supplier} invoiced {f['po_number']} above the quoted unit price. Overcharge {f['currency']} "
                f"{money(f['amount'])} {f['amount_basis']}.")
    if kind == "delivery_delay":
        return (f"{supplier} will ship {f['po_number']} on {day(f['new_date'])} instead of {day(f['planned_date'])}. "
                "The order is at risk.")
    if kind == "duplicate_invoice":
        return f"{supplier} sent {f['invoice']} a second time, as a scan. Both emails link to one invoice record."
    if kind == "bank_detail_change":
        return (f"A request to change {possessive(supplier)} bank details came from a lookalike domain. It needs a "
                "person to verify it; no record is changed.")
    if kind == "price_increase":
        return (f"{possessive(supplier)} new price list takes effect on {day(f['effective'])}: {f['rows_affected']} of "
                f"{f['rows_total']} items rise {f['percent']}%, the rest are unchanged.")
    if kind == "renewal_deadline":
        return (f"{possessive(supplier)} agreement renews on {day(f['renewal_date'])} unless notice is given by "
                f"{day(f['deadline'])}.")
    raise ValueError(f"no summary for {kind}")


# --- regions -----------------------------------------------------------------------------------------------------------

def polygons(source: str | None) -> list[tuple[int, list[float]]]:
    """Every "D(page,x1,y1,…)" polygon of a CU `source` string (a value on two lines has two, joined by ';')."""
    out = []
    for m in _SOURCE.finditer(source or ""):
        pts = [float(x) for x in m.group(2).split(",") if x.strip()]
        if len(pts) >= 4 and len(pts) % 2 == 0:
            out.append((int(m.group(1)), pts))
    return out


def box(page: int, polys: list[list[float]], sizes: dict[int, tuple[float, float]]) -> dict[str, Any] | None:
    """The box around the polygons, in fractions of the page (0–1, origin top left); None when the page is unknown."""
    if not polys or page not in sizes:
        return None
    w, h = sizes[page]
    xs = [p[i] / w for p in polys for i in range(0, len(p), 2)]
    ys = [p[i] / h for p in polys for i in range(1, len(p), 2)]
    clamp = lambda v: min(max(v, 0.0), 1.0)  # noqa: E731
    x0, x1, y0, y1 = clamp(min(xs)), clamp(max(xs)), clamp(min(ys)), clamp(max(ys))
    if x1 <= x0 or y1 <= y0:
        return None
    return {"page": page, "x": round(x0, 4), "y": round(y0, 4), "w": round(x1 - x0, 4), "h": round(y1 - y0, 4)}


def sources_in(node: Any) -> list[str]:
    """Every `source` string under a CU field (an object's sub-fields carry their own)."""
    if isinstance(node, dict):
        return ([node["source"]] if isinstance(node.get("source"), str) else []) + [
            s for v in node.values() for s in sources_in(v)]
    if isinstance(node, list):
        return [s for v in node for s in sources_in(v)]
    return []


def union_box(sources: list[str], sizes: dict[int, tuple[float, float]]) -> dict[str, Any] | None:
    polys = [p for s in sources for p in polygons(s)]
    if not polys:
        return None
    page = Counter(p for p, _ in polys).most_common(1)[0][0]
    return box(page, [pts for p, pts in polys if p == page], sizes)


def item_regions(contents: list[dict[str, Any]], count: int, sizes) -> list[dict[str, Any] | None]:
    """One box per line item, from the raw array the adapter read (same order); none when the counts differ."""
    for c in contents:
        for name in ("LineItems", "line_items"):
            raw = ((c.get("fields") or {}).get(name) or {}).get("valueArray")
            if raw is not None and len(raw) == count:
                return [union_box(sources_in(item), sizes) for item in raw]
    return [None] * count


def row_regions(contents: list[dict[str, Any]], sizes) -> dict[str, dict[str, Any]]:
    """SKU -> the box of its table row (prebuilt-layout: the price lists), first table that holds it."""
    out: dict[str, dict[str, Any]] = {}
    for c in contents:
        for table in c.get("tables") or []:
            rows: dict[int, list[dict[str, Any]]] = {}
            for cell in table.get("cells") or []:
                rows.setdefault(cell["rowIndex"], []).append(cell)
            for cells in rows.values():
                region = union_box([s for cell in cells for s in sources_in(cell)], sizes)
                for cell in cells:
                    sku = (cell.get("content") or "").strip()
                    if sku and region and sku not in out:
                        out[sku] = region
    return out


# --- page images -------------------------------------------------------------------------------------------------------

def render_pages(pdf: Path, doc_id: str, out_dir: Path, write: bool) -> list[dict[str, Any]]:
    """One WebP per page at PAGE_WIDTH_PX. Returns [{number, image, width, height, inches}]."""
    import io

    import pymupdf
    from PIL import Image

    pages = []
    with pymupdf.open(pdf) as doc:
        for i, page in enumerate(doc, start=1):
            pix = page.get_pixmap(matrix=pymupdf.Matrix(*(PAGE_WIDTH_PX / page.rect.width,) * 2), alpha=False)
            name = f"{doc_id}-p{i}.webp"
            if write:
                buf = io.BytesIO()
                Image.frombytes("RGB", (pix.width, pix.height), pix.samples).save(
                    buf, "WEBP", quality=WEBP_QUALITY, method=6)
                target = out_dir / name
                if not target.is_file() or target.read_bytes() != buf.getvalue():
                    target.write_bytes(buf.getvalue())
            pages.append({"number": i, "image": f"{HREF}/pages/{name}", "width": pix.width, "height": pix.height,
                          "inches": (page.rect.width / 72, page.rect.height / 72)})
    return pages


# --- telemetry ---------------------------------------------------------------------------------------------------------

def call_of(prices: Prices, row: dict[str, Any], stage: str, model: str | None) -> dict[str, Any]:
    """One ledger row as the site shows it. Cached input is part of input (as the Responses usage reports it)."""
    u = row.get("usage") or {}
    if row["op"] == "responses.create":
        service, models = "model", [model or row["target"]]
        tin, tout = int(u.get("input_tokens") or 0), int(u.get("output_tokens") or 0)
        cached = int((u.get("input_tokens_details") or {}).get("cached_tokens") or 0)
        pages = 0
        price = lambda: prices.response_usd(row["target"], u)  # noqa: E731
    else:
        service, tin, tout, cached, names = "content-understanding", 0, 0, 0, []
        for key, n in (u.get("tokens") or {}).items():
            name, kind = split_token_key(key)
            names.append(name)
            if kind == "output":
                tout += n
            elif kind == "cached-input":
                cached += n
            else:
                tin += n
        models = sorted(set(names))
        pages = sum(int(u.get(k) or 0) for k in ("documentPagesStandard", "documentPagesBasic", "documentPagesMinimal"))
        price = lambda: prices.cu_usd(u)  # noqa: E731
    try:
        cost: float | None = round(price(), 6)
    except UnknownPrice:
        cost = None
    end = datetime.fromisoformat(row["ts"])
    ms = int(row.get("ms") or 0)
    return {"stage": stage, "item": row["item"], "service": service, "target": row["target"], "models": models,
            "at": (end - timedelta(milliseconds=ms)).isoformat(timespec="seconds"), "ms": ms, "tokensIn": tin,
            "tokensCached": cached, "tokensOut": tout, "pages": pages, "costUsd": cost}


# --- the replay --------------------------------------------------------------------------------------------------------

def scalar(v: Any) -> str | int | float | bool | None:
    return v if v is None or isinstance(v, (str, int, float, bool)) else json.dumps(v, ensure_ascii=False)


def build(write_files: bool) -> tuple[dict[str, Any], list[str]]:
    project = config.load(ROOT, load_env=False)
    ctx = Context(project=project, store=Store(project.cache_dir), prices=Prices.load())
    data_dir = project.data_dir
    manifest = json.loads((data_dir / "manifest.json").read_text(encoding="utf-8"))
    docs_meta = {d["id"]: d for d in manifest["documents"]}
    samples = {s["email_id"]: s for s in json.loads((data_dir / "samples.json").read_text(encoding="utf-8"))}
    qa = {q["id"]: q for q in map(json.loads, (data_dir / "qa.jsonl").read_text(encoding="utf-8").splitlines()) if q}
    emails = data.emails(data_dir)
    by_id = {e["id"]: e for e in emails}
    golden = data.golden(data_dir)
    rows = fledger.read(project.ledger_path)
    by_key = {r["key"]: r for r in rows if r.get("key") and r.get("status") == "ok"}
    warnings: list[str] = []

    pages_dir = OUT_PUBLIC / "pages"
    if write_files:
        pages_dir.mkdir(parents=True, exist_ok=True)

    def ref(i: str) -> dict[str, Any]:
        if i in docs_meta:
            return {"id": i, "kind": "document", "label": docs_meta[i]["filename"], "href": f"{HREF}/{i}.pdf",
                    "page": None}
        if i in by_id:
            return {"id": i, "kind": "email", "label": f"Email: {by_id[i]['subject']}", "href": None, "page": None}
        raise ValueError(f"unknown evidence id {i}")

    def document(exp: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any] | None] | None:
        meta = docs_meta[exp["id"]]
        rec = ctx.store.read(ctx.stage_config("read-docs").get("cache", "documents"), exp["id"])
        if rec is None:
            warnings.append(f"{exp['id']}: no cached read, left out")
            return None
        pdf = data_dir / "attachments" / f"{exp['id']}.pdf"
        pages = render_pages(pdf, exp["id"], pages_dir, write_files)
        contents = (rec.get("result") or {}).get("contents") or []
        sizes = {p["pageNumber"]: (p["width"], p["height"]) for c in contents for p in c.get("pages") or []}
        for p in pages:  # the image and CU must describe the same page, or the boxes land in the wrong place
            cu = sizes.get(p["number"])
            if cu is None or any(abs(a - b) / b > 0.01 for a, b in zip(cu, p.pop("inches"))):
                warnings.append(f"{exp['id']} p{p['number']}: page size differs from the analyzer's, regions dropped")
                sizes.pop(p["number"], None)
            p.pop("inches", None)
        doc = rec["document"]

        def field_region(f: dict[str, Any]) -> dict[str, Any] | None:
            return box(f["page"], [f["region"]], sizes) if f.get("page") and f.get("region") else None

        names = [k for k in FIELD_ORDER if k in doc["fields"]] + [k for k in doc["fields"] if k not in FIELD_ORDER]
        items = doc.get("line_items") or []
        item_boxes = item_regions(contents, len(items), sizes)
        row_boxes = row_regions(contents, sizes) if doc.get("rows") else {}
        out = {
            "id": exp["id"], "source": "recorded", "kind": meta["kind"], "analyzer": rec["analyzer"],
            "format": meta["format"], "fileName": meta["filename"], "href": f"{HREF}/{exp['id']}.pdf", "pages": pages,
            "fields": [{"key": k, "value": scalar(doc["fields"][k].get("value")),
                        "confidence": doc["fields"][k].get("confidence"), "region": field_region(doc["fields"][k])}
                       for k in names],
            "lineItems": [{"sku": it.get("sku"), "description": it.get("description"), "qty": it.get("qty"),
                           "unitPrice": it.get("unit_price"), "amount": it.get("amount"),
                           "confidence": it.get("confidence"), "region": item_boxes[i]}
                          for i, it in enumerate(items)],
            "priceRows": [{"sku": r["sku"], "description": r["description"], "price2026": r["price_2026"],
                           "price2027": r["price_2027"], "region": row_boxes.get(r["sku"])}
                          for r in doc.get("rows") or []],
        }
        row = by_key.get(rec["key"])
        if row is None:
            warnings.append(f"{exp['id']}: no ledger row for the cached read, no telemetry")
        return out, call_of(ctx.prices, row, "read-docs", None) if row else None

    out_emails = []
    for e in emails:
        g = golden[e["id"]]
        rec = ctx.store.read(ctx.stage_config("triage").get("cache", "triage"), e["id"])
        if rec is None:
            raise SystemExit(f"{e['id']}: no cached triage; the inbox needs all 30")
        t = rec["triage"]
        calls = []
        row = by_key.get(rec["key"])
        if row:
            calls.append(call_of(ctx.prices, row, "triage", rec.get("model")))
        else:
            warnings.append(f"{e['id']}: no ledger row for the cached triage, no telemetry")
        documents = []
        for exp in g["documents"]:
            got = document(exp)
            if got:
                documents.append(got[0])
                if got[1]:
                    calls.append(got[1])
        flags = [flag_of(f, ref) for f in g["expected_flags"]]
        sample = samples.get(e["id"])
        out_emails.append({
            "id": e["id"],
            "tour": {"title": sample["title"], "shows": sample["shows"]} if sample else None,
            "fromName": e["from"]["name"], "fromAddress": e["from"]["address"], "subject": e["subject"],
            "date": e["date"], "body": e["body"].strip(),
            "triage": {
                "source": "recorded", "promptVersion": rec["prompt_version"], "type": t["type"],
                "intent": t["intent"], "supplier": t.get("supplier"), "language": t["language"],
                "urgency": t["urgency"], "references": t["references"], "riskFlags": t["risk_flags"],
                "senderVerified": t.get("supplier") is not None and "lookalike_domain" not in t["risk_flags"],
            },
            "documents": documents,
            # the answer key until the reconcile stage has a run (plan § 3.3); the page says so
            "case": {"source": "golden", "created": g["creates_case"],
                     "summary": summary_of(g, g["triage"].get("supplier")),
                     "needsReview": bool(flags or t["risk_flags"]), "flags": flags},
            "draft": None,
            "calls": calls,
        })

    calls = [c for e in out_emails for c in e["calls"]]
    _, gates = checks.run(ctx)
    replay = {
        "version": 2,
        "exportedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "company": {"name": manifest["company"], "mailbox": manifest["mailbox"], "from": manifest["period"]["from"],
                    "to": manifest["period"]["to"]},
        "emails": out_emails,
        "questions": [{"id": i, "source": "golden", "question": qa[i]["question"], "answer": qa[i]["expected_answer"],
                       "citations": [ref(c) for c in qa[i]["must_cite"]]} for i in QUESTIONS],
        "run": {
            "from": min(c["at"] for c in calls),
            "to": max((datetime.fromisoformat(c["at"]) + timedelta(milliseconds=c["ms"])).isoformat(timespec="seconds")
                      for c in calls),
            "calls": len(calls), "ms": sum(c["ms"] for c in calls),
            "tokensIn": sum(c["tokensIn"] for c in calls), "tokensOut": sum(c["tokensOut"] for c in calls),
            "pages": sum(c["pages"] for c in calls),
            "costUsd": round(sum(c["costUsd"] or 0 for c in calls), 4),
            "models": sorted({m for c in calls for m in c["models"]}),
            "prices": "Repriced from the recorded token and page counts at list prices: an estimate, not a bill.",
            "gates": [{"name": k, "passed": v} for k, v in gates.items()],
        },
        "scoreboard": None,  # no evaluation run yet (SPEC: never publish placeholder values)
    }
    return replay, warnings


# --- nothing of the Azure account in the output ------------------------------------------------------------------------

FORBIDDEN = {
    "an Azure host": re.compile(r"azure\.com|cognitiveservices|services\.ai|openai\.azure|windows\.net", re.I),
    "a GUID (operation, tenant or subscription id)": re.compile(
        r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I),
    "a response id": re.compile(r"\bresp_[0-9a-z]{8,}", re.I),
    "a long hex id (cache key)": re.compile(r"\b[0-9a-f]{32,}\b", re.I),
    "an Azure resource path": re.compile(r"/subscriptions/|resourceGroups|operation_id|operationId|run_id", re.I),
}
_URL = re.compile(r"https?://[^\s\"'<>)]+", re.I)


def forbidden(text: str, env_path: Path) -> list[str]:
    """Why `text` may not be published; empty when clean. Env values are named by their variable, never shown."""
    problems = [what for what, pattern in FORBIDDEN.items() if pattern.search(text)]
    for url in _URL.findall(text):  # the dataset's made-up hosts all end in .example
        if not (urlparse(url).hostname or "").endswith(".example"):
            problems.append("a URL outside the dataset's .example hosts")
            break
    if env_path.is_file():
        low = text.lower()
        for name, value in envfile.parse(env_path.read_text(encoding="utf-8-sig")).items():
            if name.startswith("MODEL_"):  # a deployment named after its model is not a secret
                continue
            host = urlparse(value).hostname or ""
            parts = {value, host, host.split(".")[0], *[p for p in urlparse(value).path.split("/") if p]}
            if any(len(p) >= 6 and p.lower() in low for p in parts):
                problems.append(f"the value of {name} (or a part of it)")
    return problems


# --- JSON the way the repo's Prettier writes it ------------------------------------------------------------------------

def pretty(v: Any, indent: int = 0, used: int = 0) -> str:
    """Prettier's JSON layout: objects one key per line, arrays of scalars on one line while they fit 80 columns."""
    pad, inner = " " * indent, " " * (indent + 2)
    if isinstance(v, dict):
        if not v:
            return "{}"
        body = ",\n".join(f"{inner}{json.dumps(k, ensure_ascii=False)}: "
                          f"{pretty(x, indent + 2, indent + 2 + len(json.dumps(k, ensure_ascii=False)) + 2)}"
                          for k, x in v.items())
        return "{\n" + body + "\n" + pad + "}"
    if isinstance(v, list):
        if not v:
            return "[]"
        if all(not isinstance(x, (dict, list)) for x in v):
            flat = "[" + ", ".join(json.dumps(x, ensure_ascii=False) for x in v) + "]"
            if used + len(flat) + 1 <= 80:
                return flat
        return "[\n" + ",\n".join(inner + pretty(x, indent + 2, indent + 2) for x in v) + "\n" + pad + "]"
    return json.dumps(v, ensure_ascii=False)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check-only", action="store_true", help="build and scan, write nothing")
    args = ap.parse_args()
    write = not args.check_only

    replay, warnings = build(write)
    text = pretty(replay) + "\n"
    project = config.load(ROOT, load_env=False)
    problems = forbidden(text, ROOT / project.raw["project"].get("env_file", ".env.local"))
    if problems:
        print("NOT WRITTEN, the replay holds: " + "; ".join(sorted(set(problems))), file=sys.stderr)
        return 1
    for w in warnings:
        print("warning: " + w)
    if not write:
        print(f"check only: {len(text) // 1024} KB of JSON, clean; nothing written")
        return 0

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(text, encoding="utf-8", newline="\n")
    pdf_bytes = 0
    for d in sorted((project.data_dir / "attachments").glob("D*.pdf")):
        target = OUT_PUBLIC / d.name
        if not target.is_file() or target.read_bytes() != d.read_bytes():
            shutil.copyfile(d, target)
        pdf_bytes += d.stat().st_size
    images = sorted((OUT_PUBLIC / "pages").glob("*.webp"))
    wanted = {p["image"].rsplit("/", 1)[1] for e in replay["emails"] for d in e["documents"] for p in d["pages"]}
    for stale in [i for i in images if i.name not in wanted]:
        stale.unlink()
    docs = sum(len(e["documents"]) for e in replay["emails"])
    print(f"wrote {OUT_JSON.relative_to(REPO)} ({len(text.encode()) // 1024} KB): {len(replay['emails'])} emails, "
          f"{docs} documents, {replay['run']['calls']} calls, USD {replay['run']['costUsd']}")
    print(f"wrote {len(wanted)} page images ({sum(i.stat().st_size for i in images if i.name in wanted) // 1024} KB) "
          f"and {docs} PDFs ({pdf_bytes // 1024} KB) under {OUT_PUBLIC.relative_to(REPO)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
