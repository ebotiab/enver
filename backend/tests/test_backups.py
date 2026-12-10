"""Automatic backups: a periodic job writes an encrypted copy of each account to a storage.

The storage here is a local folder (`file://`), which goes through the same code as a bucket.
"""

import asyncio
import datetime as dt
import json
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import asyncpg
import pytest
from cryptography.fernet import Fernet, InvalidToken
from typer.testing import CliRunner

from enver import backups
from enver.api.backup import Backup
from enver.api.common import fetch_id
from enver.cli import app as cli
from enver.db.pool import connect
from enver.demo import demo_backup
from enver.jobs import queue
from enver.jobs.schedule import Daily
from enver.jobs.tasks import SCHEDULE, TASKS
from enver.settings import PREFIX, get_settings

from .conftest import Api
from .test_backup import TODAY, without_volatile

KEY = Fernet.generate_key().decode()


@pytest.fixture
def storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    """Automatic backups on, into a local folder."""
    folder = tmp_path / "copias"
    monkeypatch.setenv(f"{PREFIX}BACKUP_STORAGE", folder.as_uri())
    monkeypatch.setenv(f"{PREFIX}BACKUP_KEY", KEY)
    monkeypatch.setenv(f"{PREFIX}BACKUP_KEEP", "3")
    get_settings.cache_clear()
    yield folder
    get_settings.cache_clear()


@pytest.fixture
async def conn(api: Api, db_url: str) -> AsyncIterator[asyncpg.Connection]:
    """A connection to the database the `api` fixture migrated, with ada and bob in it."""
    async with connect(db_url) as connection:
        yield connection


async def user_id(conn: asyncpg.Connection, email: str) -> int:
    return await fetch_id(conn, "SELECT id FROM users WHERE email = $1", email)


async def run_nightly(conn: asyncpg.Connection) -> int:
    """What the nightly tick does: queue the periodic task, which queues one job per account."""
    return await queue.run_due(conn, seconds=10, schedule=[Daily("back_up_accounts", dt.time(0))])


def files(folder: Path) -> list[Path]:
    return sorted(path for path in folder.rglob("*") if path.is_file())


def test_the_backups_run_every_night() -> None:
    assert any(periodic.task == "back_up_accounts" for periodic in SCHEDULE)


async def test_without_storage_nothing_is_backed_up_and_nothing_fails(
    api: Api, conn: asyncpg.Connection
) -> None:
    assert await run_nightly(conn) == 1
    await TASKS["back_up_account"](conn, {"user_id": await user_id(conn, "ada@example.com")})
    assert await conn.fetchval("SELECT count(*) FROM backups") == 0
    assert await conn.fetchval("SELECT count(*) FROM jobs") == 0
    listing = await api.ada.get("/api/backups")
    assert listing.status_code == 200
    assert listing.json() == {"enabled": False, "keep": 14, "backups": []}


async def test_storage_without_a_key_backs_up_nothing(
    api: Api, conn: asyncpg.Connection, storage: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv(f"{PREFIX}BACKUP_KEY")
    get_settings.cache_clear()
    await run_nightly(conn)
    assert files(storage) == []
    assert (await api.ada.get("/api/backups")).json()["enabled"] is False


async def test_a_storage_that_is_not_supported_fails_the_job_and_says_why(
    api: Api, conn: asyncpg.Connection, storage: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(f"{PREFIX}BACKUP_STORAGE", "ftp://example.com/copias")
    get_settings.cache_clear()
    ada = await user_id(conn, "ada@example.com")
    # A failed job is logged in Logfire and retried; the visor says backups are off.
    with pytest.raises(backups.BackupsMisconfiguredError, match="s3://"):
        await TASKS["back_up_account"](conn, {"user_id": ada})
    assert (await api.ada.get("/api/backups")).json()["enabled"] is False


async def test_each_account_gets_an_encrypted_copy_of_its_own_data(
    api: Api, conn: asyncpg.Connection, storage: Path
) -> None:
    await api.ada.post("/api/import", json=demo_backup(TODAY).model_dump(mode="json"))
    await api.bob.post("/api/tasks", json={"title": "Tarea de Bob"})

    await run_nightly(conn)

    stored = files(storage)
    assert len(stored) == 2
    ada, bob = await user_id(conn, "ada@example.com"), await user_id(conn, "bob@example.com")
    by_user = {path.parent.name: path for path in stored}
    assert set(by_user) == {f"user-{ada}", f"user-{bob}"}
    # Without the key, the file says nothing: no recipe, no task, not even the format's name.
    for path in stored:
        content = path.read_bytes()
        for plain in (b"Lentejas", b"Tarea de Bob", b"enver", b"tasks"):
            assert plain not in content
        with pytest.raises(InvalidToken):
            backups.unseal(content, Fernet.generate_key().decode())
    # With it, each copy holds its account and nothing of the other one.
    ada_copy = backups.unseal(by_user[f"user-{ada}"].read_bytes(), KEY)
    bob_copy = backups.unseal(by_user[f"user-{bob}"].read_bytes(), KEY)
    assert len(ada_copy.recipes) == 8
    assert "Tarea de Bob" not in ada_copy.model_dump_json()
    assert [task.title for task in bob_copy.tasks] == ["Tarea de Bob"]
    assert bob_copy.recipes == []

    listing = (await api.ada.get("/api/backups")).json()
    assert listing["enabled"] is True
    assert listing["keep"] == 3
    assert len(listing["backups"]) == 1
    assert listing["backups"][0]["size_bytes"] == by_user[f"user-{ada}"].stat().st_size


async def test_only_the_last_n_copies_of_each_account_are_kept(
    api: Api, conn: asyncpg.Connection, storage: Path
) -> None:
    ada = await user_id(conn, "ada@example.com")
    bob = await user_id(conn, "bob@example.com")
    await TASKS["back_up_account"](conn, {"user_id": bob})
    for n in range(5):
        await api.ada.post("/api/tasks", json={"title": f"Tarea {n}"})
        await TASKS["back_up_account"](conn, {"user_id": ada})

    kept = (await api.ada.get("/api/backups")).json()["backups"]
    assert len(kept) == 3
    assert len(files(storage / f"user-{ada}")) == 3
    # Newest first; the two oldest are gone from the list and from the storage.
    newest = backups.unseal(files(storage / f"user-{ada}")[-1].read_bytes(), KEY)
    oldest = backups.unseal(files(storage / f"user-{ada}")[0].read_bytes(), KEY)
    assert len(newest.tasks) == 5
    assert len(oldest.tasks) == 3
    assert [row["created_at"] for row in kept] == sorted(
        (row["created_at"] for row in kept), reverse=True
    )
    # Bob's copy does not count towards ada's, nor is it pruned by hers.
    assert len(files(storage / f"user-{bob}")) == 1


async def test_retention_removes_the_entry_for_an_already_missing_file(
    api: Api, conn: asyncpg.Connection, storage: Path
) -> None:
    ada = await user_id(conn, "ada@example.com")
    for _ in range(3):
        await TASKS["back_up_account"](conn, {"user_id": ada})
    kept = (await api.ada.get("/api/backups")).json()["backups"]
    files(storage / f"user-{ada}")[0].unlink()

    await TASKS["back_up_account"](conn, {"user_id": ada})

    listed = (await api.ada.get("/api/backups")).json()["backups"]
    assert len(listed) == 3
    assert listed[1:] == kept[:2]
    assert len(files(storage / f"user-{ada}")) == 3


async def test_a_restored_copy_leaves_the_account_as_it_was(
    api: Api, conn: asyncpg.Connection, storage: Path
) -> None:
    await api.ada.post("/api/import", json=demo_backup(TODAY).model_dump(mode="json"))
    before = (await api.ada.get("/api/export")).json()
    await run_nightly(conn)

    # Afterwards: something added, something deleted, something changed.
    await api.ada.post("/api/tasks", json={"title": "Después de la copia"})
    for recipe in (await api.ada.get("/api/recipes")).json()[:3]:
        await api.ada.delete(f"/api/recipes/{recipe['id']}")
    await api.ada.put("/api/profile", json={**before["profile"], "display_name": "Otra"})
    assert without_volatile((await api.ada.get("/api/export")).json()) != without_volatile(before)

    copy = (await api.ada.get("/api/backups")).json()["backups"][0]
    restored = await api.ada.post(f"/api/backups/{copy['id']}/restore")
    assert restored.status_code == 200
    assert restored.json()["imported"]["recipes"] == 8
    after = (await api.ada.get("/api/export")).json()
    assert without_volatile(after) == without_volatile(before)
    # Restoring does not lose the list of copies.
    assert (await api.ada.get("/api/backups")).json()["backups"] == [copy]


async def test_a_copy_that_cannot_be_read_changes_nothing(
    api: Api, conn: asyncpg.Connection, storage: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    await api.ada.post("/api/tasks", json={"title": "Antes"})
    await run_nightly(conn)
    await api.ada.post("/api/tasks", json={"title": "Después"})
    copy = (await api.ada.get("/api/backups")).json()["backups"][0]

    monkeypatch.setenv(f"{PREFIX}BACKUP_KEY", Fernet.generate_key().decode())
    get_settings.cache_clear()
    assert (await api.ada.post(f"/api/backups/{copy['id']}/restore")).status_code == 502

    monkeypatch.setenv(f"{PREFIX}BACKUP_KEY", KEY)
    get_settings.cache_clear()
    for path in files(storage):
        path.unlink()
    assert (await api.ada.post(f"/api/backups/{copy['id']}/restore")).status_code == 502

    titles = sorted(task["title"] for task in (await api.ada.get("/api/tasks")).json())
    assert titles == ["Antes", "Después"]


async def test_restoring_needs_backups_on_and_a_copy_that_exists(
    api: Api, conn: asyncpg.Connection, storage: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert (await api.ada.post("/api/backups/12345/restore")).status_code == 404
    await run_nightly(conn)
    copy = (await api.ada.get("/api/backups")).json()["backups"][0]
    monkeypatch.delenv(f"{PREFIX}BACKUP_STORAGE")
    get_settings.cache_clear()
    assert (await api.ada.post(f"/api/backups/{copy['id']}/restore")).status_code == 409


async def test_backups_need_credentials(api: Api) -> None:
    nobody = {"Authorization": "Bearer nope.nope"}
    assert (await api.ada.get("/api/backups", headers=nobody)).status_code == 401
    assert (await api.ada.post("/api/backups/1/restore", headers=nobody)).status_code == 401


async def test_the_cli_makes_a_key_and_reads_a_copy_without_the_app(
    api: Api, conn: asyncpg.Connection, storage: Path, tmp_path: Path
) -> None:
    runner = CliRunner()
    key = runner.invoke(cli, ["backups", "new-key"])
    assert key.exit_code == 0, key.output
    Fernet(key.output.strip())  # a valid key

    await api.ada.post("/api/tasks", json={"title": "Guardada"})
    await run_nightly(conn)
    ada = await user_id(conn, "ada@example.com")
    (stored,) = files(storage / f"user-{ada}")
    output = tmp_path / "copia.json"
    result = await asyncio.to_thread(
        runner.invoke, cli, ["backups", "decrypt", str(stored), "-o", str(output)]
    )
    assert result.exit_code == 0, result.output
    document = Backup.model_validate(json.loads(output.read_text()))
    assert [task.title for task in document.tasks] == ["Guardada"]


async def test_a_retried_nightly_job_does_not_store_a_second_copy(
    api: Api, conn: asyncpg.Connection, storage: Path
) -> None:
    ada = await user_id(conn, "ada@example.com")
    queued_at = dt.datetime.now(dt.UTC).isoformat()
    job = {"user_id": ada, "queued_at": queued_at}
    await TASKS["back_up_account"](conn, job)
    # The same job again, as after a failure once the copy was stored: nothing new.
    await TASKS["back_up_account"](conn, job)
    assert len(files(storage / f"user-{ada}")) == 1
    # The next night's job does store one.
    await TASKS["back_up_account"](conn, {**job, "queued_at": dt.datetime.now(dt.UTC).isoformat()})
    assert len(files(storage / f"user-{ada}")) == 2


async def test_a_copy_that_cannot_be_pruned_does_not_fail_the_new_one(
    api: Api, conn: asyncpg.Connection, storage: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ada = await user_id(conn, "ada@example.com")

    async def refuse(*args: object) -> None:
        raise PermissionError("no delete permission")

    monkeypatch.setattr(backups.obstore, "delete_async", refuse)
    for _ in range(4):
        await TASKS["back_up_account"](conn, {"user_id": ada})
    # Four stored and listed; the oldest stays until it can be deleted.
    assert len(files(storage / f"user-{ada}")) == 4
    assert len((await api.ada.get("/api/backups")).json()["backups"]) == 4

    monkeypatch.undo()
    monkeypatch.setenv(f"{PREFIX}BACKUP_STORAGE", storage.as_uri())
    monkeypatch.setenv(f"{PREFIX}BACKUP_KEY", KEY)
    monkeypatch.setenv(f"{PREFIX}BACKUP_KEEP", "3")
    get_settings.cache_clear()
    await TASKS["back_up_account"](conn, {"user_id": ada})
    assert len(files(storage / f"user-{ada}")) == 3


@pytest.mark.parametrize("url", ["s3://", "file://relative/folder"])
async def test_a_storage_address_that_cannot_be_used_turns_backups_off_on_screen(
    api: Api, storage: Path, monkeypatch: pytest.MonkeyPatch, url: str
) -> None:
    monkeypatch.setenv(f"{PREFIX}BACKUP_STORAGE", url)
    get_settings.cache_clear()
    with pytest.raises(backups.BackupsMisconfiguredError):
        backups.open_vault()
    listing = await api.ada.get("/api/backups")
    assert listing.status_code == 200
    assert listing.json()["enabled"] is False


def test_the_key_does_not_show_in_logs_or_errors(storage: Path) -> None:
    vault = backups.open_vault()
    assert vault is not None
    assert KEY not in repr(vault)
