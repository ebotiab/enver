"""`scripts/cloud-setup.sh` where no start-up hook runs it (a Claude Project's thread).

The script runs for real, in a made-up cloud session: the commands it would use to change the
machine (`make`, `pg_isready`, `sudo`, `curl`…) are stand-ins that only write down their calls.
"""

import os
import shutil
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "cloud-setup.sh"

STAND_INS = {
    # The project's own set-up: the slow part the session waits for.
    "make": 'echo "make $*" >> "$STAND_IN_DIR/calls"',
    # PostgreSQL answers, unless the test says that it is down for one check.
    "pg_isready": 'if [ -f "$STAND_IN_DIR/pg-down-once" ]; then rm "$STAND_IN_DIR/pg-down-once"; exit 1; fi',
    "docker": "exit 1",
    "npm": 'if [ "${1:-}" = --version ]; then echo 11.10.0; fi',
    "uv": "exit 0",
    # Logfire accepts the placeholder token.
    "curl": "printf 200",
    "sudo": "exit 0",
    "setsid": 'exec "$@"',
    "google-chrome": "exit 0",
}


@dataclass
class Session:
    run: Callable[..., subprocess.CompletedProcess[str]]
    directory: Path

    def set_ups(self) -> int:
        calls = self.directory / "calls"
        return calls.read_text().count("make setup") if calls.exists() else 0

    def kept(self) -> str:
        return (self.directory / "enver-cloud-env.sh").read_text()


@pytest.fixture
def session(tmp_path: Path) -> Session:
    """A cloud session whose start-up hook did not run: no `CLAUDE_ENV_FILE`, nothing prepared."""
    bash = shutil.which("bash")
    assert bash
    stand_ins = tmp_path / "bin"
    stand_ins.mkdir()
    for name, body in STAND_INS.items():
        command = stand_ins / name
        command.write_text(f"#!/bin/sh\n{body}\n")
        command.chmod(0o755)

    def run(*args: str, cloud: bool = True) -> subprocess.CompletedProcess[str]:
        env = {
            "PATH": f"{stand_ins}{os.pathsep}/usr/bin{os.pathsep}/bin",
            "HOME": str(tmp_path / "home"),
            "STAND_IN_DIR": str(tmp_path),
            "ENVER_CLOUD_SETUP_DIR": str(tmp_path),
            "CHROME_PATH": str(stand_ins / "google-chrome"),
        }
        if cloud:
            env["CLAUDE_CODE_REMOTE"] = "true"
        return subprocess.run(  # noqa: S603
            [bash, str(SCRIPT), *args],
            env=env,
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )

    return Session(run, tmp_path)


def test_wait_prepares_a_session_that_no_hook_prepared(session: Session) -> None:
    result = session.run("--wait")

    assert result.returncode == 0, result.stdout + result.stderr
    assert "ready" in result.stdout
    assert session.set_ups() == 1


def test_without_a_hook_the_variables_are_kept_in_a_file_and_named(session: Session) -> None:
    result = session.run("--wait")

    kept = session.kept()
    assert f"export ENVER_CHROME_PATH={session.directory}/bin/google-chrome" in kept
    assert "export LOGFIRE_READ_TOKEN=pylf_v1_eu_placeholder" in kept
    assert str(session.directory / "enver-cloud-env.sh") in result.stdout


def test_wait_does_not_prepare_twice(session: Session) -> None:
    session.run("--wait")

    result = session.run("--wait")

    assert result.returncode == 0
    assert session.set_ups() == 1


def test_wait_prepares_again_when_postgresql_is_gone_after_a_pause(session: Session) -> None:
    session.run("--wait")
    (session.directory / "pg-down-once").touch()

    result = session.run("--wait")

    assert result.returncode == 0, result.stdout + result.stderr
    assert session.set_ups() == 2
    # The file is written again, not added to: each variable is there once.
    assert session.kept().count("ENVER_CHROME_PATH") == 1


def test_wait_does_nothing_outside_a_cloud_session(session: Session) -> None:
    result = session.run("--wait", cloud=False)

    assert result.returncode == 0
    assert "nothing to wait for" in result.stdout
    assert session.set_ups() == 0


def test_make_gives_its_commands_the_kept_variables(tmp_path: Path) -> None:
    make = shutil.which("make")
    assert make
    (tmp_path / "enver-cloud-env.sh").write_text("export ENVER_CHROME_PATH=/kept/chrome\n")
    probe = tmp_path / "probe.mk"
    probe.write_text('probe:\n\t@echo "chrome=$$ENVER_CHROME_PATH"\n')
    env = {k: v for k, v in os.environ.items() if k not in {"ENVER_CHROME_PATH", "BASH_ENV"}}

    result = subprocess.run(  # noqa: S603
        [make, "-f", "Makefile", "-f", str(probe), "probe"],
        env={**env, "ENVER_CLOUD_SETUP_DIR": str(tmp_path)},
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )

    assert result.stdout.strip() == "chrome=/kept/chrome", result.stderr
