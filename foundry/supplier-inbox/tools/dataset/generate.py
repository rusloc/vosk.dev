#!/usr/bin/env python3
"""Generate the Kestrel Supply Co. test dataset.

    python generate.py              # writes ./data
    python generate.py --out DIR    # writes DIR
    python check.py                 # verifies what was written

Output is deterministic: running it twice gives byte-identical files.
"""
import argparse
import json
import shutil
import tempfile
from email.message import EmailMessage
from email.utils import format_datetime
from datetime import datetime
from pathlib import Path

from kestrel.catalog import (DOCS, DOC, FINDINGS, SECONDARY_FINDINGS, SUPPLIERS,
                             KESTREL, LOOKALIKE_DOMAIN)
from kestrel.emails import EMAILS, SAMPLES
from kestrel.golden import (adversarial_records, golden_records, plain, qa_records)
from kestrel.render import render
from kestrel.scan import make_scan


def write_json(path, obj):
    # newline="\n": LF on every OS, so a Windows run is byte-identical too (vosk.dev M1).
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
                    newline="\n")


def write_jsonl(path, rows):
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows),
                    encoding="utf-8", newline="\n")


def public_email(e):
    """The email as the pipeline sees it: no labels, no answers."""
    return {
        "id": e["id"], "date": e["date"], "from": e["from"], "to": e["to"],
        "subject": e["subject"], "body": e["body"], "thread_id": e["thread_id"],
        "attachments": [{"id": d, "filename": DOC[d]["filename"],
                         "path": f"attachments/{d}.pdf"} for d in e["attachments"]],
    }


def write_eml(e, out, att_dir):
    """A standard .eml file with the PDFs attached, for testing real mail ingestion."""
    msg = EmailMessage()
    msg["From"] = f"{e['from']['name']} <{e['from']['address']}>"
    msg["To"] = e["to"]
    msg["Subject"] = e["subject"]
    msg["Date"] = format_datetime(datetime.fromisoformat(e["date"]))
    msg["Message-ID"] = f"<{e['id']}@{e['from']['address'].split('@')[1]}>"
    msg["X-Thread-Id"] = e["thread_id"]
    msg.set_content(e["body"])
    for d in e["attachments"]:
        msg.add_attachment((att_dir / f"{d}.pdf").read_bytes(), maintype="application",
                           subtype="pdf", filename=DOC[d]["filename"])
    if msg.is_multipart():
        msg.set_boundary(f"=====kestrel-{e['id']}=====")
    (out / f"{e['id']}.eml").write_bytes(bytes(msg))


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", default="data", help="output folder (default: data)")
    args = ap.parse_args()
    out = Path(args.out)
    for sub in ("emails", "attachments", "eml"):
        shutil.rmtree(out / sub, ignore_errors=True)
        (out / sub).mkdir(parents=True)

    # 1. Attachments
    with tempfile.TemporaryDirectory() as tmp:
        for doc in DOCS:
            target = out / "attachments" / f"{doc['id']}.pdf"
            if doc["format"] == "digital":
                render(doc, target)
            else:
                src = Path(tmp) / f"{doc['id']}.pdf"
                render(doc, src)
                make_scan(src, target, doc["format"], doc.get("scan", {}))
            print(f"  {doc['id']}  {doc['format']:<7}  {doc['kind']:<11}  {doc['filename']}")

    # 2. Emails, as JSON and as .eml
    for e in EMAILS:
        write_json(out / "emails" / f"{e['id']}.json", public_email(e))
        write_eml(e, out / "eml", out / "attachments")

    # 3. Expected outputs and reference data
    write_jsonl(out / "golden.jsonl", golden_records())
    write_jsonl(out / "qa.jsonl", qa_records())
    write_jsonl(out / "adversarial.jsonl", adversarial_records())
    write_json(out / "findings.json", plain({"headline": FINDINGS, "secondary": SECONDARY_FINDINGS}))
    write_json(out / "samples.json",
               [{"email_id": i, "title": t, "shows": s} for i, t, s in SAMPLES])
    write_json(out / "suppliers.json", [
        {"name": s["short"], "legal_name": s["name"], "domain": s["domain"],
         "language": s["lang"], "iban": s.get("iban"), "vat_no": s.get("vat_no")}
        for s in SUPPLIERS.values()])
    write_json(out / "manifest.json", {
        "company": KESTREL["name"], "mailbox": KESTREL["mailbox"],
        "period": {"from": "2026-11-16", "to": "2026-11-27"},
        "counts": {"emails": len(EMAILS), "attachments": len(DOCS)},
        "lookalike_domain": LOOKALIKE_DOMAIN,
        "documents": [{"id": d["id"], "kind": d["kind"], "format": d["format"],
                       "supplier": SUPPLIERS[d["supplier"]]["short"], "number": d["number"],
                       "filename": d["filename"],
                       "email": next(e["id"] for e in EMAILS if d["id"] in e["attachments"])}
                      for d in DOCS],
    })
    print(f"\nWrote {len(EMAILS)} emails and {len(DOCS)} attachments to {out}/")


if __name__ == "__main__":
    main()
