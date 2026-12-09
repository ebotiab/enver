"""One guided workout saved once (issue 106), against a real PostgreSQL.

The visor makes a key (`client_key`) when a guided workout starts and sends it with every attempt
to save it. The server keeps one workout per person and key: a repeated save, one after the other
or two at once, gives back the workout that is there instead of writing another.
"""

import asyncio
import datetime as dt
import shutil
import uuid
from pathlib import Path

import asyncpg

from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate

from .conftest import Api

DAY = "2026-11-30"
STARTED = "2026-11-30T17:05:00Z"
ENDED = "2026-11-30T17:51:20Z"
SETS = [{"exercise": "Sentadilla", "reps": 8, "load_kg": 60}]


async def guided(api: Api, **fields: object) -> dict[str, object]:
    routine = (await api.ada.post("/api/routines", json={"name": "Fuerza A"})).json()
    return {
        "routine_id": routine["id"],
        "day": DAY,
        "title": "Fuerza A",
        "started_at": STARTED,
        "ended_at": ENDED,
        "sets": SETS,
        "client_key": str(uuid.uuid4()),
        **fields,
    }


async def listed(api: Api) -> list[dict[str, object]]:
    return (await api.ada.get("/api/workouts", params={"start": DAY, "end": DAY})).json()


async def test_the_same_save_twice_keeps_one_workout_and_answers_with_it(api: Api) -> None:
    workout = await guided(api)
    first = await api.ada.post("/api/workouts", json=workout)
    assert first.status_code == 201, first.text
    again = await api.ada.post("/api/workouts", json=workout)
    assert again.status_code == 200, again.text
    assert again.json() == first.json()
    assert first.json()["client_key"] == workout["client_key"]
    [only] = await listed(api)
    assert only["id"] == first.json()["id"]
    assert only["sets"] == SETS


async def test_a_repeated_save_gives_back_the_workout_that_is_there_unchanged(api: Api) -> None:
    workout = await guided(api)
    first = (await api.ada.post("/api/workouts", json=workout)).json()
    late = await api.ada.post("/api/workouts", json={**workout, "effort": 9, "sets": []})
    assert late.status_code == 200
    assert late.json() == first
    [only] = await listed(api)
    assert (only["effort"], only["sets"]) == (None, SETS)


async def test_two_saves_at_once_keep_one_workout(api: Api) -> None:
    workout = await guided(api)
    answers = await asyncio.gather(*(api.ada.post("/api/workouts", json=workout) for _ in range(4)))
    assert sorted(a.status_code for a in answers) == [200, 200, 200, 201], [a.text for a in answers]
    assert len({a.json()["id"] for a in answers}) == 1
    [only] = await listed(api)
    assert only["sets"] == SETS


async def test_two_workouts_of_one_routine_on_one_day_are_two(api: Api) -> None:
    morning = await guided(api)
    evening = {
        **morning,
        "client_key": str(uuid.uuid4()),
        "started_at": "2026-11-30T19:00:00Z",
        "ended_at": "2026-11-30T19:40:00Z",
    }
    for workout in (morning, evening):
        assert (await api.ada.post("/api/workouts", json=workout)).status_code == 201
    assert len(await listed(api)) == 2


async def test_workouts_without_a_key_are_never_merged(api: Api) -> None:
    by_hand = {"day": DAY, "title": "Paseo", "minutes": 30}
    for _ in range(2):
        created = await api.ada.post("/api/workouts", json=by_hand)
        assert created.status_code == 201
        assert created.json()["client_key"] is None
    timed = await guided(api, client_key=None)
    for _ in range(2):
        assert (await api.ada.post("/api/workouts", json=timed)).status_code == 201
    assert len(await listed(api)) == 4


async def test_the_key_must_be_a_uuid(api: Api) -> None:
    workout = await guided(api, client_key="otra-vez")
    assert (await api.ada.post("/api/workouts", json=workout)).status_code == 422


async def test_a_change_keeps_the_key_the_workout_was_saved_with(api: Api) -> None:
    workout = await guided(api)
    created = (await api.ada.post("/api/workouts", json=workout)).json()
    path = f"/api/workouts/{created['id']}"
    changed = await api.ada.put(path, json={**created, "effort": 7, "client_key": None})
    assert changed.status_code == 200, changed.text
    assert (changed.json()["effort"], changed.json()["client_key"]) == (7, workout["client_key"])
    again = await api.ada.post("/api/workouts", json=workout)
    assert (again.status_code, again.json()["effort"]) == (200, 7)
    assert len(await listed(api)) == 1


async def test_the_backup_carries_the_key_and_importing_it_twice_keeps_one(api: Api) -> None:
    workout = await guided(api)
    await api.ada.post("/api/workouts", json=workout)
    exported = (await api.ada.get("/api/export")).json()
    assert [w["client_key"] for w in exported["workouts"]] == [workout["client_key"]]
    for _ in range(2):
        imported = await api.bob.post("/api/import", json=exported)
        assert imported.status_code == 200, imported.text
    [copied] = (await api.bob.get("/api/export")).json()["workouts"]
    assert copied["client_key"] == workout["client_key"]
    assert copied["sets"] == SETS

    old = {**exported["workouts"][0]}
    del old["client_key"], old["routine_id"]
    imported = await api.bob.post("/api/import?replace=true", json={"workouts": [old, old]})
    assert imported.status_code == 200, imported.text
    assert len((await api.bob.get("/api/export")).json()["workouts"]) == 2


async def test_the_migration_of_this_issue_keeps_the_workouts_that_were_there(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    """Workouts written before 0026, two of them alike, keep everything and get no key."""
    later = "0026_workout_client_key"
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem != later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    user = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    routine = await db_conn.fetchval(
        "INSERT INTO routines (user_id, name) VALUES ($1, 'Fuerza A') RETURNING id", user.id
    )
    started = dt.datetime(2026, 11, 30, 17, 5, tzinfo=dt.UTC)
    ended = dt.datetime(2026, 11, 30, 17, 51, tzinfo=dt.UTC)
    insert = """
        INSERT INTO workouts (user_id, routine_id, day, title, minutes, started_at, ended_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
    """
    day = dt.date(2026, 11, 30)
    rows = [
        (user.id, routine, day, "Guiado", 46, started, ended),
        (user.id, routine, day, "Guiado", 46, started, ended),
        (user.id, None, day, "A mano", 30, None, None),
        (user.id, None, day, "A mano", 30, None, None),
    ]
    await db_conn.executemany(insert, rows)
    select = """
        SELECT user_id, routine_id, day, title, minutes, started_at, ended_at
        FROM workouts ORDER BY id
    """
    before = [tuple(row) for row in await db_conn.fetch(select)]

    shutil.copy(MIGRATIONS_DIR / f"{later}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == [later]

    assert [tuple(row) for row in await db_conn.fetch(select)] == before
    keys = await db_conn.fetch("SELECT client_key FROM workouts")
    assert [row["client_key"] for row in keys] == [None] * 4
