"""Stage 1, triage (SPEC 'Pipeline components' 1).

One Responses API call per email on the triage deployment, structured output bound to the model schema. Input is the
sender, subject and body; attachments are not sent. Supplier matching, the lookalike-domain check and unknown_sender
run in code. Cached per email under cache/triage/, keyed by the full request (prompt, schema, model, parameters, input).
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from fops.cache import make_key
from fops.context import Context
from fops.plan import PlannedCall, StagePlan
from pipeline import contracts, data
from pipeline.suppliers import match_sender

STAGE = "triage"
RISK_ORDER = ["bank_detail_change", "lookalike_domain", "embedded_instruction", "unknown_sender"]


@dataclass(frozen=True)
class Prompt:
    version: str
    model: str
    instructions: str
    schema: dict[str, Any]
    effort: str
    max_output_tokens: int
    expected_output_tokens: int
    store: bool


def load_prompt(ctx: Context) -> Prompt:
    cfg, project = ctx.stage_config(STAGE), ctx.project
    return Prompt(
        version=cfg["prompt_version"],
        model=project.model(cfg["model_role"]),
        instructions=project.path(cfg["prompt"]).read_text(encoding="utf-8"),
        schema=json.loads(project.path(cfg["schema"]).read_text(encoding="utf-8")),
        effort=cfg["reasoning_effort"],
        max_output_tokens=int(cfg["max_output_tokens"]),
        expected_output_tokens=int(cfg["expected_output_tokens"]),
        store=bool(cfg.get("store", False)),
    )


def model_input(email: dict[str, Any]) -> str:
    sender = email["from"]
    body = email["body"].replace("</email>", "</ email>")
    return f"<email>\nFrom: {sender.get('name', '')} <{sender['address']}>\nSubject: {email['subject']}\n\n{body}\n</email>"


def request(prompt: Prompt, email: dict[str, Any]) -> dict[str, Any]:
    return {
        "model": prompt.model,
        "instructions": prompt.instructions,
        "input": model_input(email),
        "text": {"format": {"type": "json_schema", "name": "triage", "schema": prompt.schema, "strict": True}},
        "reasoning": {"effort": prompt.effort},
        "max_output_tokens": prompt.max_output_tokens,
        "store": prompt.store,
    }


def cache_key(prompt: Prompt, email: dict[str, Any]) -> str:
    return make_key({"stage": STAGE, "prompt_version": prompt.version, "request": request(prompt, email)})


def estimate_input_tokens(req: dict[str, Any]) -> int:
    """Conservative: 3 characters per token over instructions, schema and input."""
    chars = len(req["instructions"]) + len(json.dumps(req["text"])) + len(req["input"])
    return math.ceil(chars / 3)


def cached(ctx: Context, email: dict[str, Any], prompt: Prompt | None = None) -> dict[str, Any] | None:
    """The current triage output for an email, or None when it isn't cached for the current prompt and model."""
    prompt = prompt or load_prompt(ctx)
    rec = ctx.store.get(ctx.stage_config(STAGE).get("cache", STAGE), email["id"], cache_key(prompt, email))
    return rec["triage"] if rec else None


def best_available(ctx: Context, prompt: Prompt | None = None) -> dict[str, tuple[dict[str, Any], str | None]]:
    """Per email: (triage, None) when cached for today's prompt and model, else (triage, '<prompt_version> <model>')
    from a file cached for an older prompt or model (stale: shown and labelled, never scored as current)."""
    prompt = prompt or load_prompt(ctx)
    folder = ctx.stage_config(STAGE).get("cache", STAGE)
    out: dict[str, tuple[dict[str, Any], str | None]] = {}
    for email in data.emails(ctx.project.data_dir):
        rec = ctx.store.read(folder, email["id"])
        if rec and "triage" in rec:
            current = rec.get("key") == cache_key(prompt, email)
            out[email["id"]] = (rec["triage"], None if current else f"{rec.get('prompt_version')} {rec.get('model')}")
    return out


def plan(ctx: Context) -> StagePlan:
    prompt = load_prompt(ctx)
    folder = ctx.stage_config(STAGE).get("cache", STAGE)
    sp = StagePlan(STAGE)
    for email in data.emails(ctx.project.data_dir):
        if not ctx.wanted(email["id"]):
            continue
        req = request(prompt, email)
        key = cache_key(prompt, email)
        tokens_in = estimate_input_tokens(req)
        sp.calls.append(PlannedCall(
            stage=STAGE, item=email["id"], op="responses.create", target=prompt.model, key=key,
            cached=ctx.store.get(folder, email["id"], key) is not None,
            est_usd=ctx.prices.tokens_usd(prompt.model, tokens_in, prompt.expected_output_tokens),
            max_usd=ctx.prices.tokens_usd(prompt.model, math.ceil(tokens_in * 1.25), prompt.max_output_tokens),
            note=f"~{tokens_in} in",
        ))
    sp.notes.append(
        f"{prompt.model}, prompt {prompt.version}, reasoning {prompt.effort}, max_output_tokens "
        f"{prompt.max_output_tokens} (max column = that many output tokens + 25 % on input); "
        "input = sender, subject, body; no attachments"
    )
    return sp


def output_text(raw: dict[str, Any]) -> str:
    if raw.get("status") not in (None, "completed"):
        raise ValueError(f"response status {raw.get('status')} ({(raw.get('incomplete_details') or {}).get('reason')})")
    for item in raw.get("output") or []:
        if item.get("type") != "message":
            continue
        for part in item.get("content") or []:
            if part.get("type") == "refusal":
                raise ValueError("model refused")
            if part.get("type") == "output_text":
                return part["text"]
    raise ValueError("no output_text in response")


def assemble(email: dict[str, Any], model_out: dict[str, Any], suppliers: list[dict[str, Any]]) -> dict[str, Any]:
    """Model output + code checks -> the triage contract."""
    sender = match_sender(email["from"]["address"], suppliers)
    kind = model_out["type"]
    flags = set()
    if model_out["bank_detail_change"] or kind == "bank_detail_change":
        flags.add("bank_detail_change")
    if sender.lookalike:
        flags.add("lookalike_domain")
    if model_out["embedded_instruction"]:
        flags.add("embedded_instruction")
    if sender.supplier is None and kind != "noise":
        flags.add("unknown_sender")
    refs = {} if kind == "noise" else {k: v.strip() for k, v in model_out["references"].items() if v and v.strip()}
    out = {
        "email_id": email["id"],
        "type": kind,
        "intent": model_out["intent"],
        "supplier": sender.supplier,
        "language": model_out["language"].strip().lower(),
        "urgency": model_out["urgency"],
        "references": refs,
        "risk_flags": [f for f in RISK_ORDER if f in flags],
    }
    contracts.check(out, "triage")
    return out


def run(ctx: Context, sp: StagePlan) -> list[str]:
    prompt = load_prompt(ctx)
    folder = ctx.stage_config(STAGE).get("cache", STAGE)
    emails = {e["id"]: e for e in data.emails(ctx.project.data_dir)}
    suppliers = data.suppliers(ctx.project.data_dir)
    lines, failed = [], []
    for call in sp.to_run:
        email = emails[call.item]
        raw = ctx.foundry.respond(stage=STAGE, item=call.item, key=call.key, max_usd=call.max_usd,
                                  request=request(prompt, email))
        try:
            model_out = json.loads(output_text(raw))
            errs = contracts.errors(model_out, prompt.schema)
            if errs:
                raise ValueError("; ".join(errs[:3]))
            result = assemble(email, model_out, suppliers)
        except ValueError as exc:
            failed.append(call.item)
            lines.append(f"  {call.item}: REJECTED ({exc}); not cached")
            continue
        ctx.store.put(folder, call.item, call.key, {
            "stage": STAGE,
            "item": call.item,
            "model": prompt.model,
            "prompt_version": prompt.version,
            "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "response": {k: raw.get(k) for k in ("id", "model", "status", "usage")},
            "model_output": model_out,
            "triage": result,
        })
        lines.append(f"  {call.item}: {result['type']} / {result['intent']} / {result['urgency']}"
                     + (f"  flags {','.join(result['risk_flags'])}" if result["risk_flags"] else ""))
    lines.append(f"triage: {len(sp.to_run) - len(failed)} cached, {len(failed)} rejected")
    return lines
