"""The routine of a working day in the profile (issue 15, part 4), against a real PostgreSQL."""

import shutil
from pathlib import Path

import asyncpg

from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate

from .conftest import Api

ROUTINE = {
    "wake_up": "07:00",
    "breakfast": "07:30",
    "lunch": "13:30",
    "snack": None,
    "dinner": "20:30",
    "bed": "23:30",
}


async def test_a_new_profile_has_no_routine(api: Api) -> None:
    routine = (await api.ada.get("/api/profile")).json()["day_routine"]
    assert routine == dict.fromkeys(ROUTINE)


async def test_the_profile_keeps_the_hours_of_a_working_day(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    saved = await api.ada.put("/api/profile", json={**profile, "day_routine": ROUTINE})
    assert saved.status_code == 200, saved.text
    stored = (await api.ada.get("/api/profile")).json()["day_routine"]
    assert stored == {
        key: None if value is None else f"{value}:00" for key, value in ROUTINE.items()
    }
    # Saving the rest of the profile with it keeps it; bob's stays empty.
    renamed = {**(await api.ada.get("/api/profile")).json(), "display_name": "Ada"}
    await api.ada.put("/api/profile", json=renamed)
    assert (await api.ada.get("/api/profile")).json()["day_routine"]["lunch"] == "13:30:00"
    assert (await api.bob.get("/api/profile")).json()["day_routine"]["lunch"] is None


async def test_a_routine_hour_must_be_an_hour(api: Api) -> None:
    refused = await api.ada.put("/api/profile", json={"day_routine": {"lunch": "25:00"}})
    assert refused.status_code == 422
    unknown = await api.ada.put("/api/profile", json={"day_routine": {"siesta": "15:00"}})
    assert unknown.status_code == 422


async def test_the_routine_travels_in_the_backup(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "day_routine": ROUTINE})
    exported = (await api.ada.get("/api/export")).json()
    assert exported["profile"]["day_routine"]["dinner"] == "20:30:00"
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    assert (await api.bob.get("/api/profile")).json()["day_routine"]["dinner"] == "20:30:00"


async def test_the_migrations_of_this_issue_keep_the_rows_that_were_there(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    """Rows written before 0015 to 0017 (repeating tasks and events, the routine) stay as they were."""
    later = ("0015_task_repeat", "0016_event_repeat", "0017_day_routine")
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem not in later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    user = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    await db_conn.execute(
        "INSERT INTO profiles (user_id, display_name, timezone) VALUES ($1, 'Ada', 'Europe/Madrid')",
        user.id,
    )
    await db_conn.execute(
        "INSERT INTO tasks (user_id, title, due_on) VALUES ($1, 'Antes', '2026-11-30')", user.id
    )
    await db_conn.execute(
        "INSERT INTO events (user_id, title, starts_on) VALUES ($1, 'Antes', '2026-11-30')", user.id
    )

    for stem in later:
        shutil.copy(MIGRATIONS_DIR / f"{stem}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == list(later)

    profile = await db_conn.fetchrow(
        "SELECT display_name, timezone, day_routine FROM profiles WHERE user_id = $1", user.id
    )
    assert profile is not None
    assert (profile["display_name"], profile["timezone"], profile["day_routine"]) == (
        "Ada",
        "Europe/Madrid",
        {},
    )
    task = await db_conn.fetchrow("SELECT title, repeat, previous_id FROM tasks")
    assert task is not None
    assert tuple(task) == ("Antes", None, None)
    event = await db_conn.fetchrow("SELECT title, repeat, repeat_until FROM events")
    assert event is not None
    assert tuple(event) == ("Antes", None, None)
