"""CLI gates and doctor, offline: nothing here reaches the network."""

from __future__ import annotations

import json
import re

import pytest

from fops import cli, doctor
from fops.prices import Prices
from fops.tests import fakes

ENV_NAMES = ["FOUNDRY_PROJECT_ENDPOINT", "FOUNDRY_RESOURCE_ENDPOINT", "FOUNDRY_TENANT_ID", "FOUNDRY_SUBSCRIPTION_ID"]
TENANT = "00000000-1111-2222-3333-444444444444"


@pytest.fixture
def no_env(monkeypatch):
    for name in ENV_NAMES:
        monkeypatch.delenv(name, raising=False)


def run_cli(args, capsys, tmp_path, monkeypatch):
    monkeypatch.setattr(cli.config, "load", lambda root=None: fakes.project(tmp_path))
    code = cli.main(args)
    return code, capsys.readouterr().out


def test_triage_dry_run_prints_plan_and_digest(capsys, tmp_path, monkeypatch):
    code, out = run_cli(["triage", "--only", "em-019"], capsys, tmp_path, monkeypatch)
    assert code == 0 and "dry run: nothing was called" in out
    assert re.search(r"--go [0-9a-f]{10}", out)


def test_wrong_digest_is_refused(capsys, tmp_path, monkeypatch):
    code, out = run_cli(["triage", "--only", "em-019", "--go", "0000000000"], capsys, tmp_path, monkeypatch)
    assert code == 2 and "refused" in out


def test_read_docs_refused_until_triage_is_cached(capsys, tmp_path, monkeypatch):
    code, out = run_cli(["read-docs", "--only", "D05", "--go", "x"], capsys, tmp_path, monkeypatch)
    assert code == 2 and "not final" in out


def test_cap_below_worst_case_is_refused(capsys, tmp_path, monkeypatch):
    _, out = run_cli(["triage", "--only", "em-019", "--cap", "0.0001"], capsys, tmp_path, monkeypatch)
    digest = re.search(r"--go ([0-9a-f]{10})", out).group(1)
    code, out = run_cli(["triage", "--only", "em-019", "--cap", "0.0001", "--go", digest], capsys, tmp_path, monkeypatch)
    assert code == 2 and "above the cap" in out


def test_plan_json_and_infra_stub(capsys, tmp_path, monkeypatch):
    code, out = run_cli(["plan", "triage", "--json"], capsys, tmp_path, monkeypatch)
    assert code == 0 and json.loads(out)[0]["totals"]["paid_calls"] == 30
    code, out = run_cli(["infra", "plan"], capsys, tmp_path, monkeypatch)
    assert code == 0 and "not built yet" in out


def test_doctor_stops_before_network_without_env(no_env, tmp_path, capsys):
    class Boom:
        def __getattr__(self, name):
            raise AssertionError("doctor touched the network")

    code = doctor.run(fakes.project(tmp_path), Prices.load(), foundry=Boom())
    out = capsys.readouterr().out
    assert code == 1 and "FOUNDRY_TENANT_ID is not set" in out and "stopped before any network call" in out


def test_doctor_prints_owner_login_command_when_profile_has_no_account(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", "https://res-x.services.ai.azure.com/api/projects/p1")
    monkeypatch.setenv("FOUNDRY_RESOURCE_ENDPOINT", "https://res-x.services.ai.azure.com/")
    monkeypatch.setenv("FOUNDRY_TENANT_ID", TENANT)
    monkeypatch.setenv("FOPS_AZURE_CONFIG_DIR", str(tmp_path / "azp"))
    monkeypatch.setenv("AZURE_CONFIG_DIR", "restored-after-test")
    monkeypatch.setattr(doctor.shutil, "which", lambda _: "az")
    code = doctor.run(fakes.project(tmp_path), Prices.load(), foundry=object())
    out = capsys.readouterr().out
    assert code == 1 and "az login --tenant <tenant>" in out and "AZURE_CONFIG_DIR" in out
    assert TENANT not in out and "res-x" not in out


def test_tenant_accounts_counts_without_exposing(tmp_path):
    folder = tmp_path / "azp"
    folder.mkdir()
    profile = {"subscriptions": [
        {"id": "sub-1", "tenantId": TENANT, "user": {"name": "someone@example.com"}},
        {"id": "sub-2", "tenantId": "other", "user": {"name": "other@example.com"}},
    ]}
    (folder / "azureProfile.json").write_text("﻿" + json.dumps(profile), encoding="utf-8")
    assert doctor.tenant_accounts(folder, TENANT, "sub-1") == (1, True)
    assert doctor.tenant_accounts(folder, TENANT, "sub-2") == (1, False)
    assert doctor.tenant_accounts(folder, "nope", None) == (0, False)


def test_describe_redacts_ids_accounts_and_urls():
    msg = doctor.describe(ValueError(f"tenant {TENANT} user a.b@example.com at https://x.example/y failed"))
    assert TENANT not in msg and "a.b@example.com" not in msg and "https://" not in msg
    assert "az login --tenant <tenant>" in doctor.describe(RuntimeError("Please run 'az login' to setup account."))
