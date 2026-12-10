"""Progress per exercise: the sets done in each workout and how the load moved over time."""

import datetime as dt

import asyncpg

from .conftest import Api

MONDAY = dt.date(2026, 11, 30)


def day(offset: int = 0) -> str:
    return (MONDAY + dt.timedelta(days=offset)).isoformat()


GYM = {
    "name": "Fuerza A",
    "exercises": [
        {"name": "Press banca", "sets": 3, "reps": "8-10", "load": "40 kg"},
        {"name": "Plancha", "sets": 2, "reps": "30 s"},
    ],
}


def press(*sets: tuple[int | None, float | None]) -> list[dict[str, object]]:
    return [{"exercise": "Press banca", "reps": reps, "load_kg": load} for reps, load in sets]


async def log(api: Api, routine_id: int, offset: int, sets: list[dict[str, object]]) -> dict:
    workout = {"routine_id": routine_id, "day": day(offset), "title": "Fuerza A", "sets": sets}
    created = await api.ada.post("/api/workouts", json=workout)
    assert created.status_code == 201, created.text
    return created.json()


async def test_a_workout_keeps_its_sets_in_order(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=GYM)).json()
    sets = press((10, 40), (9, 40), (8, 42.5))
    sets.append({"exercise": " Plancha ", "reps": None})
    workout = await log(api, routine["id"], 0, sets)
    assert workout["sets"][-1] == {"exercise": "Plancha", "reps": None, "load_kg": None}

    [listed] = (await api.ada.get(f"/api/workouts?start={day()}&end={day()}")).json()
    assert listed["sets"] == [
        {"exercise": "Press banca", "reps": 10, "load_kg": 40},
        {"exercise": "Press banca", "reps": 9, "load_kg": 40},
        {"exercise": "Press banca", "reps": 8, "load_kg": 42.5},
        {"exercise": "Plancha", "reps": None, "load_kg": None},
    ]
    # Rows are replaced whole: sending fewer sets keeps only those.
    changed = {**listed, "sets": press((10, 40))}
    assert (await api.ada.put(f"/api/workouts/{workout['id']}", json=changed)).status_code == 200
    [listed] = (await api.ada.get(f"/api/workouts?start={day()}&end={day()}")).json()
    assert listed["sets"] == press((10, 40))


async def test_a_workout_can_still_be_logged_without_sets(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=GYM)).json()
    workout = {"routine_id": routine["id"], "day": day(), "title": "Fuerza A", "minutes": 40}
    created = await api.ada.post("/api/workouts", json=workout)
    assert created.status_code == 201
    assert created.json()["sets"] == []


async def test_a_set_needs_an_exercise_and_sensible_numbers(api: Api) -> None:
    for wrong in (
        {"exercise": "", "reps": 10},
        {"exercise": "Press banca", "reps": -1},
        {"exercise": "Press banca", "load_kg": -5},
        # More than the column holds once rounded to two decimals.
        {"exercise": "Press banca", "load_kg": 9999.996},
    ):
        workout = {"day": day(), "title": "Fuerza A", "sets": [wrong]}
        assert (await api.ada.post("/api/workouts", json=workout)).status_code == 422


async def test_deleting_a_workout_deletes_its_sets(api: Api, db_url: str) -> None:
    routine = (await api.ada.post("/api/routines", json=GYM)).json()
    workout = await log(api, routine["id"], 0, press((10, 40), (10, 40)))
    assert (await api.ada.delete(f"/api/workouts/{workout['id']}")).status_code == 204

    conn = await asyncpg.connect(db_url)
    try:
        left = await conn.fetchval(
            "SELECT count(*) FROM workout_sets WHERE workout_id = $1", workout["id"]
        )
    finally:
        await conn.close()
    assert left == 0
    progress = (await api.ada.get(f"/api/routines/{routine['id']}/progress")).json()
    assert progress[0]["last"] is None


async def test_each_exercise_shows_its_last_session_and_how_its_load_moved(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=GYM)).json()
    await log(api, routine["id"], -14, press((10, 37.5), (10, 37.5)))
    await log(api, routine["id"], -7, press((10, 40), (8, 40)))
    # A session with reps but no load counts as the last one, with nothing to draw.
    await log(api, routine["id"], -3, [{"exercise": "Plancha", "reps": 1}])
    await log(api, routine["id"], 0, press((10, 42.5), (9, 40), (8, 40)))

    progress = (await api.ada.get(f"/api/routines/{routine['id']}/progress")).json()
    assert [p["exercise"] for p in progress] == ["Press banca", "Plancha"]
    bench, plank = progress
    assert bench["last"] == {
        "day": day(),
        "sets": [
            {"reps": 10, "load_kg": 42.5},
            {"reps": 9, "load_kg": 40},
            {"reps": 8, "load_kg": 40},
        ],
    }
    # One point per session, the heaviest set of it, oldest first.
    assert bench["history"] == [
        {"day": day(-14), "load_kg": 37.5},
        {"day": day(-7), "load_kg": 40},
        {"day": day(), "load_kg": 42.5},
    ]
    assert plank["last"] == {"day": day(-3), "sets": [{"reps": 1, "load_kg": None}]}
    assert plank["history"] == []


async def test_an_exercise_without_history_has_only_its_plan(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=GYM)).json()
    progress = (await api.ada.get(f"/api/routines/{routine['id']}/progress")).json()
    assert progress == [
        {"exercise": "Press banca", "last": None, "history": []},
        {"exercise": "Plancha", "last": None, "history": []},
    ]


async def test_an_exercise_is_followed_by_its_name_across_routines(api: Api) -> None:
    first = (await api.ada.post("/api/routines", json=GYM)).json()
    other = {"name": "Fuerza B", "exercises": [{"name": "press  BANCA"}]}
    second = (await api.ada.post("/api/routines", json=other)).json()
    await log(api, first["id"], -7, press((10, 40)))

    [progress] = (await api.ada.get(f"/api/routines/{second['id']}/progress")).json()
    assert progress["exercise"] == "press  BANCA"
    assert progress["last"] == {"day": day(-7), "sets": [{"reps": 10, "load_kg": 40}]}


async def test_the_progress_of_a_missing_routine_is_not_found(api: Api) -> None:
    assert (await api.ada.get("/api/routines/999/progress")).status_code == 404


async def test_a_load_is_kept_with_two_decimals(api: Api) -> None:
    workout = {"day": day(), "title": "Fuerza A", "sets": press((10, 33.333))}
    created = (await api.ada.post("/api/workouts", json=workout)).json()
    assert created["sets"][0]["load_kg"] == 33.33
    [listed] = (await api.ada.get(f"/api/workouts?start={day()}&end={day()}")).json()
    assert listed["sets"][0]["load_kg"] == 33.33


async def test_an_older_backup_without_sets_still_imports(api: Api) -> None:
    document = {"format": "enver", "version": 1, "workouts": [{"day": day(), "title": "Paseo"}]}
    assert (await api.ada.post("/api/import", json=document)).status_code == 200
    [workout] = (await api.ada.get(f"/api/workouts?start={day()}&end={day()}")).json()
    assert workout["sets"] == []
