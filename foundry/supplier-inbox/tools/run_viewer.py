"""Moved into fops: `python -m fops viewer [--out PATH]` (fops/viewer.py). This wrapper keeps the old command working.

    .venv\\Scripts\\python.exe tools\\run_viewer.py [--out PATH]
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fops import cli  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(cli.main(["--project", str(ROOT), "viewer", *sys.argv[1:]]))
