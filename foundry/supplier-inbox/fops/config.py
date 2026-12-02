"""Project config: fops.toml plus process env (after loading the project's env file)."""

from __future__ import annotations

import os
import tomllib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fops import envfile

CONFIG_NAME = "fops.toml"


class ConfigError(RuntimeError):
    pass


@dataclass
class Project:
    root: Path
    raw: dict[str, Any]
    env_names_loaded: list[str] = field(default_factory=list)

    @property
    def name(self) -> str:
        return self.raw["project"]["name"]

    @property
    def data_dir(self) -> Path:
        return self.root / self.raw["project"].get("data_dir", "data")

    @property
    def cache_dir(self) -> Path:
        return self.root / self.raw["project"].get("cache_dir", "cache")

    @property
    def ledger_path(self) -> Path:
        return self.cache_dir / "ledger.jsonl"

    @property
    def spend_cap(self) -> float:
        return float(self.raw.get("spend", {}).get("cap_usd_per_run", 1.0))

    @property
    def cu(self) -> dict[str, Any]:
        return self.raw.get("content_understanding", {})

    @property
    def azure_config_dir(self) -> Path:
        """The isolated Azure CLI profile folder: FOPS_AZURE_CONFIG_DIR, else [azure].config_dir."""
        raw = os.environ.get("FOPS_AZURE_CONFIG_DIR") or self.raw.get("azure", {}).get("config_dir", "~/.azure-foundry")
        return Path(raw).expanduser()

    def path(self, rel: str) -> Path:
        return self.root / rel

    def env_name(self, key: str) -> str:
        return self.raw["env"][key]

    def env(self, key: str) -> str | None:
        return os.environ.get(self.env_name(key)) or None

    def require_env(self, key: str) -> str:
        value = self.env(key)
        if not value:
            raise ConfigError(f"{self.env_name(key)} is not set (put it in {self.raw['project'].get('env_file')})")
        return value

    def model(self, role: str) -> str:
        spec = self.raw["models"][role]
        return os.environ.get(spec["env"]) or spec["default"]

    def stages(self) -> dict[str, dict[str, Any]]:
        return self.raw.get("stages", {})

    def stage(self, name: str) -> dict[str, Any]:
        try:
            return self.stages()[name]
        except KeyError:
            raise ConfigError(f"unknown stage {name!r}; known: {', '.join(self.stages())}") from None


def find_root(start: Path) -> Path:
    for folder in (start, *start.parents):
        if (folder / CONFIG_NAME).is_file():
            return folder
    raise ConfigError(f"no {CONFIG_NAME} in {start} or its parents")


def load(root: Path | None = None, *, load_env: bool = True) -> Project:
    root = (root or find_root(Path.cwd())).resolve()
    raw = tomllib.loads((root / CONFIG_NAME).read_text(encoding="utf-8"))
    loaded: list[str] = []
    if load_env:
        loaded = envfile.load(root / raw["project"].get("env_file", ".env.local"))
    return Project(root=root, raw=raw, env_names_loaded=loaded)
