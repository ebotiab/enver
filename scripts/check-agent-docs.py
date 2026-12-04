"""Check that both coding assistants can load the shared project instructions."""

import tomllib
from pathlib import Path

root = Path(__file__).resolve().parents[1]
if "@AGENTS.md" not in (root / "CLAUDE.md").read_text().splitlines():
    raise SystemExit("CLAUDE.md must import the shared AGENTS.md")

with (root / ".codex/config.toml").open("rb") as config_file:
    limit = tomllib.load(config_file).get("project_doc_max_bytes", 32 * 1024)
size = (root / "AGENTS.md").stat().st_size
if size > limit:
    raise SystemExit(
        f"AGENTS.md is {size} bytes. Codex loads only {limit}. "
        "Shorten the instructions or raise project_doc_max_bytes in .codex/config.toml."
    )
