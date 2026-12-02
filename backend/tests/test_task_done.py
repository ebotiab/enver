"""Marking a task done without sending the rest of it (issue 18), against a real PostgreSQL.

A tick may arrive late or twice (a retry after a lost answer, another device): it must never
undo what was edited meanwhile, nor do twice what marking a task done does once.
"""

import asyncio
from typing import Any

from .conftest import Api


async def make(api: Api, **fields: Any) -> dict[str, Any]:
    created = await api.ada.post("/api/tasks", json={"title": "Llamar al banco", **fields})
    assert created.status_code == 201, created.text
    return created.json()


async def mark(api: Api, task: dict[str, Any], done: bool = True) -> dict[str, Any]:
    saved = await api.ada.put(f"/api/tasks/{task['id']}/done", json={"done": done})
    assert saved.status_code == 200, saved.text
    return saved.json()


async def open_tasks(api: Api) -> list[dict[str, Any]]:
    return (await api.ada.get("/api/tasks")).json()


async def test_it_changes_whether_the_task_is_done_and_nothing_else(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", notes="Por la mañana")
    # Edited on another device after this one last saw it.
    edited = {
        **task,
        "title": "Llamar al banco y al seguro",
        "due_on": "2026-12-02",
        "repeat": "yearly",
    }
    assert (await api.ada.put(f"/api/tasks/{task['id']}", json=edited)).status_code == 200

    done = await mark(api, task)
    assert (done["done"], done["done_at"] is not None) == (True, True)
    assert (done["title"], done["notes"], done["due_on"], done["repeat"]) == (
        "Llamar al banco y al seguro",
        "Por la mañana",
        "2026-12-02",
        "yearly",
    )
    # It is the edited task that repeats: its next comes a year after the new date.
    assert [t["due_on"] for t in await open_tasks(api)] == ["2027-12-02"]

    reopened = await mark(api, task, done=False)
    assert (reopened["done"], reopened["done_at"]) == (False, None)
    assert reopened["title"] == "Llamar al banco y al seguro"


async def test_marking_it_again_keeps_the_first_completion_time(api: Api) -> None:
    task = await make(api)
    first = await mark(api, task)
    again = await mark(api, task)
    assert again["done_at"] == first["done_at"]


async def test_marking_a_repeating_task_twice_brings_only_one_next(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    await mark(api, task)
    await mark(api, task)
    assert [t["due_on"] for t in await open_tasks(api)] == ["2026-12-07"]
    # Not even when both arrive at once (the same tick sent again before the first answer).
    other = await make(api, title="Regar", due_on="2026-11-30", repeat="weekly")
    await asyncio.gather(mark(api, other), mark(api, other))
    assert [t["title"] for t in await open_tasks(api)].count("Regar") == 1


async def test_a_tick_sent_again_does_not_bring_back_a_next_that_was_deleted(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    await mark(api, task)
    [following] = await open_tasks(api)
    assert (await api.ada.delete(f"/api/tasks/{following['id']}")).status_code == 204
    # The same tick, sent again because its answer was lost: the task was already done.
    await mark(api, task)
    assert await open_tasks(api) == []


async def test_a_monthly_task_of_the_31st_keeps_its_day_when_marked(api: Api) -> None:
    task = await make(api, due_on="2027-01-31", repeat="monthly")
    await mark(api, task)
    [february] = await open_tasks(api)
    assert february["due_on"] == "2027-02-28"
    await mark(api, february)
    assert [t["due_on"] for t in await open_tasks(api)] == ["2027-03-31"]


async def test_opening_it_again_takes_the_next_back(api: Api) -> None:
    task = await make(api, due_on="2026-11-30", repeat="weekly")
    await mark(api, task)
    await mark(api, task, done=False)
    assert [t["id"] for t in await open_tasks(api)] == [task["id"]]


async def test_a_task_that_is_not_there_is_not_found(api: Api) -> None:
    task = await make(api)
    assert (await api.ada.delete(f"/api/tasks/{task['id']}")).status_code == 204
    gone = await api.ada.put(f"/api/tasks/{task['id']}/done", json={"done": True})
    assert gone.status_code == 404


async def test_it_needs_to_be_told_done_or_not(api: Api) -> None:
    task = await make(api)
    assert (await api.ada.put(f"/api/tasks/{task['id']}/done", json={})).status_code == 422
    assert [t["id"] for t in await open_tasks(api)] == [task["id"]]
