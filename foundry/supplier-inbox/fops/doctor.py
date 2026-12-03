"""`doctor`: free, read-only checks. Local files and env names, the isolated Azure CLI profile, then (if those pass)
an Entra token for the project's tenant, the project's deployments, the CU default model mapping and the custom
analyzers.

Only GET requests and token requests. Never prints a value from env, a token, an endpoint, a tenant id or an account
name. Never runs `az login` or `az account set`: if the profile has no account for the tenant, it prints the owner's
one-time command and stops.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Callable

from fops import analyzers
from fops.config import Project
from fops.foundry import AI_SCOPE, CU_SCOPE, Foundry, use_isolated_profile
from fops.prices import Prices

_SHAPES = {
    "project_endpoint": re.compile(r"^https://[a-z0-9-]+\.services\.ai\.azure\.com/api/projects/[^/\s]+/?$", re.I),
    "resource_endpoint": re.compile(r"^https://[a-z0-9-]+\.(services\.ai|cognitiveservices)\.azure\.com/?$", re.I),
    "tenant_id": re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I),
}
_OPTIONAL = {"subscription_id": _SHAPES["tenant_id"]}
_REDACT = [
    (re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I), "<id>"),
    (re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+"), "<account>"),
    (re.compile(r"https?://\S+"), "<url>"),
]
_FORBIDDEN_SKU = re.compile(r"provisioned|managed", re.I)  # PTU and managed compute are forbidden (SPEC Scope)


def tenant_accounts(folder: Path, tenant: str, subscription: str | None) -> tuple[int, bool]:
    """Count the profile's subscriptions in the tenant (local file read, no az call, nothing printed from it)."""
    profile = folder / "azureProfile.json"
    if not profile.is_file() or not tenant:
        return 0, False
    try:
        subs = json.loads(profile.read_text(encoding="utf-8-sig")).get("subscriptions") or []
    except ValueError:
        return 0, False
    mine = [s for s in subs if str(s.get("tenantId", "")).lower() == tenant.lower()]
    return len(mine), bool(subscription) and any(str(s.get("id", "")).lower() == subscription.lower() for s in mine)


def _ps_path(folder: Path, home: str) -> str:
    text = str(folder)
    return "$HOME" + text[len(home):] if text.lower().startswith(home.lower()) else text


def describe(exc: BaseException) -> str:
    text = str(exc)
    if "az login" in text or type(exc).__name__ == "CredentialUnavailableError":
        return ("the Azure CLI has no sign-in for the FOUNDRY_TENANT_ID tenant. The owner runs "
                "`az login --tenant <tenant>` (docs/m2-setup.md section 7); the agent never does.")
    first = (text.strip().splitlines() or [""])[0][:240]
    for pattern, repl in _REDACT:
        first = pattern.sub(repl, first)
    return f"{type(exc).__name__}: {first}"


def run(project: Project, prices: Prices, out: Callable[[str], None] = print, foundry: Foundry | None = None) -> int:
    problems = 0

    def ok(msg: str) -> None:
        out(f"  ok    {msg}")

    def bad(msg: str) -> None:
        nonlocal problems
        problems += 1
        out(f"  FAIL  {msg}")

    def warn(msg: str) -> None:
        out(f"  warn  {msg}")

    out("doctor: free, read-only checks (token + GET requests only; nothing billed, nothing written)")
    out("local")
    if sys.version_info[:2] == (3, 12):
        ok(f"python {sys.version.split()[0]}")
    else:
        bad(f"python {sys.version.split()[0]}, expected 3.12")
    d = project.data_dir
    n_emails, n_pdfs = len(list((d / "emails").glob("em-*.json"))), len(list((d / "attachments").glob("D*.pdf")))
    (ok if (n_emails, n_pdfs) == (30, 17) else bad)(f"dataset: {n_emails} emails, {n_pdfs} attachments")
    env_file = project.raw["project"].get("env_file", ".env.local")
    if project.env_names_loaded:
        ok(f"{env_file}: loaded {', '.join(sorted(project.env_names_loaded))} (names only)")
    else:
        warn(f"{env_file}: not found or added nothing (process env is used as is)")

    out("env (names and shape only)")
    missing = False
    for key, shape in _SHAPES.items():
        name, value = project.env_name(key), project.env(key)
        if not value:
            bad(f"{name} is not set")
            missing = True
        elif not shape.match(value.strip()):
            bad(f"{name} is set but doesn't look like a {key.replace('_', ' ')}")
            missing = True
        else:
            ok(f"{name} set, shape ok")
    for key, shape in _OPTIONAL.items():
        name, value = project.env_name(key), project.env(key)
        if value and not shape.match(value.strip()):
            bad(f"{name} is set but doesn't look like an id")
            missing = True
        elif value:
            ok(f"{name} set, shape ok")
    for name in ("AZURE_CLIENT_ID", "AZURE_TENANT_ID", "AZURE_CLIENT_SECRET"):
        if os.environ.get(name):
            warn(f"{name} is set in this shell; fops ignores it (CLI sign-in only), other tools may not")
    for role in project.raw["models"]:
        out(f"  info  model {role}: deployment {project.model(role)}")
    if shutil.which("az"):
        ok("Azure CLI found")
    else:
        bad("Azure CLI (az) not on PATH")
        missing = True
    if missing:
        out(f"doctor: {problems} problem(s); stopped before any network call")
        return 1

    out("azure cli profile (isolated; the default ~/.azure profile is never used)")
    folder = use_isolated_profile(project)
    home = str(Path.home())
    shown = "~" + str(folder)[len(home):] if str(folder).lower().startswith(home.lower()) else str(folder)
    ok(f"AZURE_CONFIG_DIR = {shown}")
    tenant, subscription = project.env("tenant_id") or "", project.env("subscription_id")
    n_accounts, has_sub = tenant_accounts(folder, tenant, subscription)
    if not n_accounts:
        bad(f"no account for the FOUNDRY_TENANT_ID tenant in {shown}")
        out("  one-time sign-in, by the owner (PowerShell), then run doctor again:")
        out(f'    $env:AZURE_CONFIG_DIR="{_ps_path(folder, home)}"; az login --tenant <tenant>')
        return 1
    ok(f"{n_accounts} subscription(s) for the tenant in this profile")
    if subscription:
        (ok if has_sub else bad)(f"FOUNDRY_SUBSCRIPTION_ID {'found' if has_sub else 'not found'} in this profile")
    else:
        warn("FOUNDRY_SUBSCRIPTION_ID not set: the CLI's default subscription for the tenant is used")

    f = foundry or Foundry(project, prices)
    out("entra (token request for FOUNDRY_TENANT_ID through the Azure CLI)")
    for scope in (AI_SCOPE, CU_SCOPE):
        try:
            ok(f"token for {scope}: valid for {f.token_seconds_left(scope) // 60} min")
        except Exception as exc:  # noqa: BLE001 - report any auth failure plainly
            bad(f"token for {scope}: {describe(exc)}")
            out(f"doctor: {problems} problem(s); stopped before the GET requests")
            return 1

    out("project (GET deployments, api-version v1)")
    try:
        deps = f.list_deployments()
        by_name = {x.get("name"): x for x in deps}
        for x in deps:
            sku = (x.get("sku") or {}).get("name", "?")
            line = f"deployment {x.get('name')}: {x.get('modelName')} {x.get('modelVersion', '')} sku {sku}"
            (bad if _FORBIDDEN_SKU.search(str(sku)) else ok)(line + (" (forbidden sku)" if _FORBIDDEN_SKU.search(str(sku)) else ""))
        for role in project.raw["models"]:
            name = project.model(role)
            if name not in by_name:
                bad(f"model {role}: no deployment named {name}")
    except Exception as exc:  # noqa: BLE001
        bad(f"list deployments: {describe(exc)}")

    out("content understanding (GET defaults, GET analyzers)")
    try:
        mapping = (f.cu_defaults() or {}).get("modelDeployments") or {}
        wrong = 0
        for model, deployment in project.cu.get("expected_defaults", {}).items():
            got = mapping.get(model)
            wrong += got != deployment
            (ok if got == deployment else bad)(f"default {model} -> {got or 'unmapped'} (expected {deployment})")
        if wrong:
            out("  set them from fops.toml: python -m fops cu-defaults (plan), then --go <digest> (free PATCH)")
    except Exception as exc:  # noqa: BLE001
        bad(f"CU defaults: {describe(exc)}")
    for analyzer_id in analyzers.custom_ids(project):
        try:
            _, sha = analyzers.definition(project, analyzer_id)
            live = f.cu_analyzer(analyzer_id)
            if live is None:
                warn(f"analyzer {analyzer_id}: not created yet (read-docs --go creates it)")
            elif analyzers.live_sha(live) == sha:
                ok(f"analyzer {analyzer_id}: {live.get('status', '?')}, definition current")
            else:
                warn(f"analyzer {analyzer_id}: exists, definition differs (read-docs --go replaces it)")
        except Exception as exc:  # noqa: BLE001
            bad(f"analyzer {analyzer_id}: {describe(exc)}")

    out(f"doctor: {'all checks passed' if not problems else f'{problems} problem(s)'}")
    return 1 if problems else 0
