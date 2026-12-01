"""Tasks that repeat every week, month or year (issue 15, part 2), against a real PostgreSQL."""

import asyncio
from typing import Any

from .conftest import Api


async def make(api: Api, **fields: Any) -> dict[str, Any]:
    created = await api.ada.post("/api/tasks", json={"title": "Pagar el alquiler", **fields})
    assert created.status_code == 201, created.text
    return created.json()


async def tick(api: Api, task: dict[str, Any], done: bool = True) -> dict[str, Any]:
    saved = await api.ada.put(f"/api/tasks/{task['id']}", json={**task, "done": done})
    assert saved.status_code == 200, saved.text
    return saved.json()


async def open_tasks(api: Api) -> list[dict[str, Any]]:
    return (await api.ada.get("/api/tasks")).json()


async def test_completing_a_repeating_task_brings_the_next_with_its_date(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly", notes="El de la escalera")
    assert task["repeat"] == "weekly"
    await tick(api, task)
    [following] = await open_tasks(api)
    assert following["id"] != task["id"]
    assert (following["title"], following["notes"], following["repeat"]) == (
        "Pagar el alquiler",
        "El de la escalera",
        "weekly",
    )
    assert (following["due_on"], following["done"]) == ("2026-12-07", False)


async def test_every_kind_of_repetition_moves_the_date(api: Api) -> None:
    for repeat, after in (("monthly", "2027-01-15"), ("yearly", "2027-12-15")):
        task = await make(api, title=repeat, due_on="2026-12-15", repeat=repeat)
        await tick(api, task)
        assert [t["due_on"] for t in await open_tasks(api) if t["title"] == repeat] == [after]


async def test_a_monthly_task_of_the_31st_falls_on_the_last_day_of_shorter_months(
    api: Api,
) -> None:
    task = await make(api, due_on="2027-01-31", repeat="monthly")
    await tick(api, task)
    [february] = await open_tasks(api)
    assert february["due_on"] == "2027-02-28"
    # Editing it without moving its date keeps the 31st for the months after.
    february = (
        await api.ada.put(f"/api/tasks/{february['id']}", json={**february, "notes": "Con recibo"})
    ).json()
    await tick(api, february)
    [march] = await open_tasks(api)
    assert march["due_on"] == "2027-03-31"


async def test_moving_the_date_moves_the_day_it_repeats_on(api: Api) -> None:
    task = await make(api, due_on="2027-01-31", repeat="monthly")
    moved = (
        await api.ada.put(f"/api/tasks/{task['id']}", json={**task, "due_on": "2027-01-10"})
    ).json()
    await tick(api, moved)
    assert [t["due_on"] for t in await open_tasks(api)] == ["2027-02-10"]


async def test_completing_the_same_task_twice_brings_only_one_next(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    done = await tick(api, task)
    await tick(api, done)
    assert len(await open_tasks(api)) == 1
    # Not even when both arrive at once (two devices, a double tap).
    other = await make(api, title="Regar", due_on="2026-11-30", repeat="weekly")
    await asyncio.gather(tick(api, other), tick(api, other))
    assert [t["title"] for t in await open_tasks(api)].count("Regar") == 1


async def test_unticking_it_takes_the_next_back_and_leaves_no_duplicates(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    done = await tick(api, task)
    reopened = await tick(api, done, done=False)
    assert [t["id"] for t in await open_tasks(api)] == [task["id"]]
    await tick(api, reopened)
    assert [t["due_on"] for t in await open_tasks(api)] == ["2026-12-07"]


async def test_unticking_keeps_a_next_that_was_already_completed(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    done = await tick(api, task)
    [second] = await open_tasks(api)
    await tick(api, second)
    await tick(api, done, done=False)
    done_ids = [t["id"] for t in (await api.ada.get("/api/tasks?state=done")).json()]
    assert second["id"] in done_ids
    assert sorted(t["due_on"] for t in await open_tasks(api)) == ["2026-11-30", "2026-12-14"]


async def test_it_can_stop_repeating_without_losing_the_completed_ones(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    await tick(api, task)
    [following] = await open_tasks(api)
    stopped = (
        await api.ada.put(f"/api/tasks/{following['id']}", json={**following, "repeat": None})
    ).json()
    assert stopped["repeat"] is None
    await tick(api, stopped)
    assert await open_tasks(api) == []
    done = (await api.ada.get("/api/tasks?state=done")).json()
    assert sorted(t["id"] for t in done) == sorted([task["id"], following["id"]])


async def test_a_task_created_done_brings_its_next(api: Api) -> None:
    await make(api, due_on="2026-11-30", repeat="weekly", done=True)
    assert [t["due_on"] for t in await open_tasks(api)] == ["2026-12-07"]


async def test_a_repeating_task_needs_a_date(api: Api) -> None:
    created = await api.ada.post("/api/tasks", json={"title": "Sin fecha", "repeat": "weekly"})
    assert created.status_code == 422
    unknown = await api.ada.post(
        "/api/tasks", json={"title": "Raro", "due_on": "2026-11-30", "repeat": "daily"}
    )
    assert unknown.status_code == 422


async def test_today_shows_whether_a_task_repeats(api: Api) -> None:
    await make(api, due_on="2026-11-30", repeat="monthly")
    today = (await api.ada.get("/api/today?date=2026-11-30")).json()
    assert [t["repeat"] for t in today["tasks"]] == ["monthly"]


async def test_another_person_cannot_complete_it_nor_get_its_next(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    refused = await api.bob.put(f"/api/tasks/{task['id']}", json={**task, "done": True})
    assert refused.status_code == 404
    assert (await api.bob.get("/api/tasks?state=all")).json() == []
    assert [t["id"] for t in await open_tasks(api)] == [task["id"]]


async def test_a_weekly_task_made_monthly_repeats_on_the_day_of_its_date(api: Api) -> None:
    task = await make(api, due_on="2027-01-31", repeat="weekly")
    await tick(api, task)
    [second] = await open_tasks(api)
    assert second["due_on"] == "2027-02-07"
    monthly = (
        await api.ada.put(f"/api/tasks/{second['id']}", json={**second, "repeat": "monthly"})
    ).json()
    await tick(api, monthly)
    assert [t["due_on"] for t in await open_tasks(api)] == ["2027-03-07"]


async def test_unticking_keeps_a_next_that_was_changed_and_adds_no_other(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    done = await tick(api, task)
    [second] = await open_tasks(api)
    await api.ada.put(
        f"/api/tasks/{second['id']}", json={**second, "repeat": None, "notes": "La última"}
    )
    reopened = await tick(api, done, done=False)
    # What the person changed stays; ticking again brings no second copy of it.
    assert sorted(t["id"] for t in await open_tasks(api)) == sorted([task["id"], second["id"]])
    await tick(api, reopened)
    [kept] = await open_tasks(api)
    assert (kept["id"], kept["repeat"], kept["notes"]) == (second["id"], None, "La última")
