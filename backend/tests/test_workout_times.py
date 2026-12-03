"""When a workout started and ended (issue 92), against a real PostgreSQL."""

import datetime as dt
import shutil
from pathlib import Path

import asyncpg

from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate

from .conftest import Api

DAY = "2026-11-30"
STARTED = "2026-11-30T17:05:00Z"
ENDED = "2026-11-30T17:51:20Z"
WORKOUT = {"day": DAY, "title": "Fuerza A", "started_at": STARTED, "ended_at": ENDED}


def same_instant(text: str, expected: str) -> bool:
    return text.replace("+00:00", "Z") == expected


async def test_a_workout_keeps_its_times_and_counts_its_minutes_from_them(api: Api) -> None:
    created = await api.ada.post("/api/workouts", json=WORKOUT)
    assert created.status_code == 201, created.text
    workout = created.json()
    assert same_instant(workout["started_at"], STARTED)
    assert same_instant(workout["ended_at"], ENDED)
    assert workout["minutes"] == 46

    listed = (await api.ada.get("/api/workouts", params={"start": DAY, "end": DAY})).json()
    assert [(w["minutes"], same_instant(w["started_at"], STARTED)) for w in listed] == [(46, True)]


async def test_minutes_given_win_over_the_times(api: Api) -> None:
    created = await api.ada.post("/api/workouts", json={**WORKOUT, "minutes": 40})
    assert created.json()["minutes"] == 40


async def test_a_workout_cannot_end_before_it_started(api: Api) -> None:
    backwards = {**WORKOUT, "started_at": ENDED, "ended_at": STARTED}
    assert (await api.ada.post("/api/workouts", json=backwards)).status_code == 422
    created = (await api.ada.post("/api/workouts", json=WORKOUT)).json()
    changed = await api.ada.put(f"/api/workouts/{created['id']}", json=backwards)
    assert changed.status_code == 422


async def test_times_need_a_time_zone(api: Api) -> None:
    naive = {**WORKOUT, "started_at": "2026-11-30T18:05:00"}
    assert (await api.ada.post("/api/workouts", json=naive)).status_code == 422


async def test_a_workout_logged_by_hand_has_no_times(api: Api) -> None:
    created = (await api.ada.post("/api/workouts", json={"day": DAY, "title": "Paseo"})).json()
    assert (created["started_at"], created["ended_at"], created["minutes"]) == (None, None, None)


async def test_a_change_keeps_the_times_sent_back_and_drops_those_left_out(api: Api) -> None:
    created = (await api.ada.post("/api/workouts", json=WORKOUT)).json()
    path = f"/api/workouts/{created['id']}"
    kept = (await api.ada.put(path, json={**created, "effort": 7})).json()
    assert same_instant(kept["started_at"], STARTED)
    assert kept["effort"] == 7
    dropped = await api.ada.put(path, json={"day": DAY, "title": "Fuerza A", "minutes": 46})
    assert (dropped.json()["started_at"], dropped.json()["ended_at"]) == (None, None)


async def test_the_backup_carries_the_times_and_an_old_one_still_imports(api: Api) -> None:
    await api.ada.post("/api/workouts", json=WORKOUT)
    exported = (await api.ada.get("/api/export")).json()
    assert (await api.bob.post("/api/import?replace=true", json=exported)).status_code == 200
    [copied] = (await api.bob.get("/api/export")).json()["workouts"]
    assert same_instant(copied["started_at"], STARTED)
    assert same_instant(copied["ended_at"], ENDED)
    assert copied["minutes"] == 46

    old = {**exported["workouts"][0]}
    del old["started_at"], old["ended_at"]
    imported = await api.bob.post("/api/import?replace=true", json={"workouts": [old]})
    assert imported.status_code == 200, imported.text
    [plain] = (await api.bob.get("/api/export")).json()["workouts"]
    assert (plain["started_at"], plain["ended_at"], plain["minutes"]) == (None, None, 46)


async def test_the_migration_of_this_issue_keeps_the_workouts_that_were_there(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    """Workouts written before 0024 keep everything and have no times."""
    later = "0024_workout_times"
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem != later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    user = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    await db_conn.execute(
        "INSERT INTO workouts (user_id, day, title, minutes, effort) VALUES ($1, $2, 'Antes', 30, 6)",
        user.id,
        dt.date(2026, 11, 30),
    )

    shutil.copy(MIGRATIONS_DIR / f"{later}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == [later]

    row = await db_conn.fetchrow(
        "SELECT title, minutes, effort, started_at, ended_at FROM workouts WHERE user_id = $1",
        user.id,
    )
    assert row is not None
    assert tuple(row) == ("Antes", 30, 6, None, None)
