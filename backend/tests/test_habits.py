"""Habits: weekdays, streaks, history by range, order and archive (issue 14), against PostgreSQL."""

from typing import Any

from .conftest import Api

WEDNESDAY = "2026-12-02"
THURSDAY = "2026-12-03"


async def make(api: Api, **fields: Any) -> dict[str, Any]:
    created = await api.ada.post("/api/habits", json={"name": "Leer", **fields})
    assert created.status_code == 201, created.text
    return created.json()


async def tick(api: Api, habit: dict[str, Any], *days: str) -> None:
    for day in days:
        assert (await api.ada.put(f"/api/habits/{habit['id']}/checks/{day}")).status_code == 204


async def habits(api: Api, query: str = "") -> list[dict[str, Any]]:
    response = await api.ada.get(f"/api/habits{query}")
    assert response.status_code == 200, response.text
    return response.json()


async def test_a_new_habit_is_due_every_day_unless_it_says_which(api: Api) -> None:
    every_day = await make(api)
    assert every_day["weekdays"] == [1, 2, 3, 4, 5, 6, 7]
    assert (every_day["archived"], every_day["current_streak"], every_day["best_streak"]) == (
        False,
        0,
        0,
    )
    some = await make(api, name="Correr", weekdays=[5, 1, 3, 3])
    assert some["weekdays"] == [1, 3, 5]
    assert (
        await api.ada.post("/api/habits", json={"name": "X", "weekdays": []})
    ).status_code == 422
    assert (
        await api.ada.post("/api/habits", json={"name": "X", "weekdays": [8]})
    ).status_code == 422


async def test_each_habit_carries_its_streaks_up_to_the_day_asked_for(api: Api) -> None:
    habit = await make(api)
    await tick(api, habit, "2026-11-25", "2026-11-26", "2026-11-28", "2026-11-29", "2026-11-30")
    # 27 was missed; on Tuesday 1, not ticked yet, the run up to Monday 30 still stands.
    [on_tuesday] = await habits(api, "?day=2026-12-01")
    assert (on_tuesday["current_streak"], on_tuesday["best_streak"]) == (3, 3)
    assert on_tuesday["done"] is False
    # On Wednesday, Tuesday was due and missed: the streak is broken.
    [on_wednesday] = await habits(api, f"?day={WEDNESDAY}")
    assert (on_wednesday["current_streak"], on_wednesday["best_streak"]) == (0, 3)


async def test_days_a_habit_is_not_due_neither_break_it_nor_show_in_today(api: Api) -> None:
    # Monday, Wednesday and Friday.
    habit = await make(api, name="Correr", weekdays=[1, 3, 5])
    await tick(api, habit, "2026-11-25", "2026-11-27", "2026-11-30")
    [on_thursday] = await habits(api, f"?day={THURSDAY}")
    # Wednesday 2 was due and is not ticked: on Thursday it has broken the streak.
    assert on_thursday["current_streak"] == 0
    assert on_thursday["due"] is False
    [on_wednesday] = await habits(api, f"?day={WEDNESDAY}")
    assert (on_wednesday["current_streak"], on_wednesday["due"]) == (3, True)

    every_day = await make(api, name="Leer")
    today = (await api.ada.get(f"/api/today?date={THURSDAY}")).json()
    assert [h["name"] for h in today["habits"]] == [every_day["name"]]
    today = (await api.ada.get(f"/api/today?date={WEDNESDAY}")).json()
    assert [h["name"] for h in today["habits"]] == ["Correr", "Leer"]


async def test_changing_the_weekdays_keeps_the_name_and_order_and_null_keeps_them(api: Api) -> None:
    habit = await make(api)
    body = {"name": "Leer", "position": 0, "weekdays": [6, 7]}
    assert (await api.ada.put(f"/api/habits/{habit['id']}", json=body)).status_code == 204
    assert (await habits(api))[0]["weekdays"] == [6, 7]
    body = {"name": "Leer más", "position": 0}
    assert (await api.ada.put(f"/api/habits/{habit['id']}", json=body)).status_code == 204
    [saved] = await habits(api)
    assert (saved["name"], saved["weekdays"]) == ("Leer más", [6, 7])


async def test_the_history_by_range_has_every_tick_between_two_days(api: Api) -> None:
    read = await make(api)
    run = await make(api, name="Correr")
    await tick(api, read, "2026-11-29", "2026-11-30", WEDNESDAY)
    await tick(api, run, "2026-11-30")
    response = await api.ada.get(f"/api/habits/checks?start=2026-11-30&end={WEDNESDAY}")
    assert response.status_code == 200
    assert response.json() == [
        {"habit_id": read["id"], "day": "2026-11-30"},
        {"habit_id": run["id"], "day": "2026-11-30"},
        {"habit_id": read["id"], "day": WEDNESDAY},
    ]
    # Its history starts at its first tick when that is earlier than the day it was created.
    assert [h["since"] for h in await habits(api)] == ["2026-11-29", "2026-11-30"]
    backwards = await api.ada.get(f"/api/habits/checks?start={WEDNESDAY}&end=2026-11-30")
    assert backwards.status_code == 422
    too_long = await api.ada.get("/api/habits/checks?start=2025-01-01&end=2026-12-31")
    assert too_long.status_code == 422


async def test_habits_can_be_put_in_a_new_order(api: Api) -> None:
    first, second, third = [await make(api, name=name) for name in ("Uno", "Dos", "Tres")]
    order = {"ids": [third["id"], first["id"], second["id"]]}
    assert (await api.ada.put("/api/habits/order", json=order)).status_code == 204
    assert [h["name"] for h in await habits(api)] == ["Tres", "Uno", "Dos"]
    twice = {"ids": [first["id"], first["id"]]}
    assert (await api.ada.put("/api/habits/order", json=twice)).status_code == 422
    unknown = {"ids": [first["id"], 999_999]}
    assert (await api.ada.put("/api/habits/order", json=unknown)).status_code == 404
    # Nothing moved on a refused order.
    assert [h["name"] for h in await habits(api)] == ["Tres", "Uno", "Dos"]


async def test_a_change_without_a_position_keeps_the_habit_in_its_place(api: Api) -> None:
    first, second = await make(api, name="Uno"), await make(api, name="Dos", position=1)
    order = {"ids": [second["id"], first["id"]]}
    assert (await api.ada.put("/api/habits/order", json=order)).status_code == 204
    # Renamed without saying where it goes: "Uno" stays second, at position 1.
    body = {"name": "Uno bis"}
    assert (await api.ada.put(f"/api/habits/{first['id']}", json=body)).status_code == 204
    assert [(h["name"], h["position"]) for h in await habits(api)] == [("Dos", 0), ("Uno bis", 1)]
    # A position that is sent still moves it.
    body = {"name": "Uno bis", "position": 5}
    assert (await api.ada.put(f"/api/habits/{first['id']}", json=body)).status_code == 204
    assert [(h["name"], h["position"]) for h in await habits(api)] == [("Dos", 0), ("Uno bis", 5)]


async def test_archiving_takes_a_habit_out_of_today_and_keeps_its_history(api: Api) -> None:
    habit = await make(api)
    await tick(api, habit, "2026-11-30", "2026-12-01")
    body = {"name": "Leer", "position": 0, "archived": True}
    assert (await api.ada.put(f"/api/habits/{habit['id']}", json=body)).status_code == 204

    assert await habits(api) == []
    today = (await api.ada.get(f"/api/today?date={WEDNESDAY}")).json()
    assert today["habits"] == []
    [archived] = await habits(api, f"?archived=true&day={WEDNESDAY}")
    assert (archived["archived"], archived["current_streak"]) == (True, 2)
    checks = await api.ada.get(f"/api/habits/checks?start=2026-11-30&end={WEDNESDAY}")
    assert len(checks.json()) == 2

    # Brought back, with its history.
    body = {"name": "Leer", "position": 0, "archived": False}
    assert (await api.ada.put(f"/api/habits/{habit['id']}", json=body)).status_code == 204
    [back] = await habits(api, f"?day={WEDNESDAY}")
    assert (back["archived"], back["current_streak"]) == (False, 2)
    assert await habits(api, "?archived=true") == []
