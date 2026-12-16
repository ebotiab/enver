"""Two people share one database and never see or touch each other's rows.

Every resource is created by `ada`; `bob` then tries to read, change and delete it. A row of
someone else looks exactly like a row that does not exist: 404, and nothing in any list.
"""

import datetime as dt
import json
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path

import httpx
import pytest
from cryptography.fernet import Fernet

from enver.api import calendars
from enver.db.pool import connect
from enver.jobs.tasks import TASKS
from enver.settings import PREFIX, get_settings

from .conftest import Api, Script, ask, call, done, tool_error, use_tool

DAY = "2026-11-30"

#: For each resource: where to create it, a valid body, and the lists that must stay empty for bob.
RESOURCES = {
    "tasks": ("/api/tasks", {"title": "Privada"}, ["/api/tasks?state=all"]),
    "events": (
        "/api/events",
        {"title": "Privado", "starts_on": DAY},
        [f"/api/events?start={DAY}&end={DAY}"],
    ),
    "habits": ("/api/habits", {"name": "Privado"}, ["/api/habits"]),
    "routines": ("/api/routines", {"name": "Privada"}, ["/api/routines"]),
    "workouts": (
        "/api/workouts",
        {
            "day": DAY,
            "title": "Privado",
            "sets": [{"exercise": "Privado", "reps": 5, "load_kg": 40}],
        },
        [f"/api/workouts?start={DAY}&end={DAY}"],
    ),
    "recipes": ("/api/recipes", {"name": "Privada"}, ["/api/recipes"]),
    "pantry": ("/api/pantry", {"name": "Privado"}, ["/api/pantry"]),
    "accounts": ("/api/accounts", {"name": "Privada"}, ["/api/accounts"]),
    "transactions": (
        "/api/transactions",
        {"day": DAY, "description": "Privado", "amount_cents": 100},
        ["/api/transactions?month=2026-11"],
    ),
    "fixed-expenses": (
        "/api/fixed-expenses",
        {"name": "Privado", "amount_cents": 100, "start_month": "2026-11"},
        ["/api/fixed-expenses"],
    ),
    "planned-incomes": (
        "/api/planned-incomes",
        {"name": "Privado", "amount_cents": 100, "start_month": "2026-11"},
        ["/api/planned-incomes"],
    ),
    "savings-goals": (
        "/api/savings-goals",
        {"name": "Privado", "target_cents": 100, "target_day": DAY},
        ["/api/savings-goals"],
    ),
    "flat-items": ("/api/flat-items", {"title": "Privada"}, ["/api/flat-items"]),
    "guidelines": (
        "/api/guidelines",
        {"title": "Privada", "starts_on": DAY},
        ["/api/guidelines"],
    ),
    "calendars": (
        "/api/calendars",
        {"name": "Privado", "url": "https://calendario.example/privado.ics"},
        ["/api/calendars"],
    ),
}


@pytest.mark.parametrize("resource", list(RESOURCES))
async def test_another_user_cannot_see_change_or_delete_a_row(api: Api, resource: str) -> None:
    path, body, lists = RESOURCES[resource]
    created = await api.ada.post(path, json=body)
    assert created.status_code == 201
    row = f"{path}/{created.json()['id']}"

    for listing in lists:
        assert (await api.bob.get(listing)).json() == []
    assert (await api.bob.put(row, json=body)).status_code == 404
    assert (await api.bob.delete(row)).status_code == 404
    # Still there, unchanged, for its owner.
    assert (await api.ada.delete(row)).status_code == 204


async def test_rows_cannot_point_to_another_users_rows(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json={"name": "De Ada"})).json()
    recipe = (await api.ada.post("/api/recipes", json={"name": "De Ada"})).json()
    category = (await api.ada.get("/api/categories")).json()[0]
    account = (await api.ada.post("/api/accounts", json={"name": "De Ada"})).json()
    habit = (await api.ada.post("/api/habits", json={"name": "De Ada"})).json()

    workout = {"day": DAY, "title": "Ajeno", "routine_id": routine["id"]}
    assert (await api.bob.post("/api/workouts", json=workout)).status_code == 404
    advice = {"title": "Ajena", "starts_on": DAY, "routine_ids": [routine["id"]]}
    assert (await api.bob.post("/api/guidelines", json=advice)).status_code == 404
    mine = (await api.bob.post("/api/guidelines", json={**advice, "routine_ids": []})).json()
    assert (await api.bob.put(f"/api/guidelines/{mine['id']}", json=advice)).status_code == 404
    assert (await api.bob.get("/api/guidelines")).json()[0]["routine_ids"] == []
    meal = {"recipe_id": recipe["id"]}
    assert (await api.bob.put(f"/api/meals/{DAY}/lunch", json=meal)).status_code == 404
    movement = {
        "day": DAY,
        "description": "Ajeno",
        "amount_cents": 1,
        "category_id": category["id"],
    }
    assert (await api.bob.post("/api/transactions", json=movement)).status_code == 404
    source = (await api.ada.get("/api/categories?kind=income")).json()[0]
    salary = {**movement, "kind": "income", "category_id": source["id"]}
    assert (await api.bob.post("/api/transactions", json=salary)).status_code == 404
    assert source["id"] not in [
        c["id"] for c in (await api.bob.get("/api/categories?kind=income")).json()
    ]
    in_account = {
        "day": DAY,
        "description": "Ajeno",
        "amount_cents": 1,
        "account_id": account["id"],
    }
    assert (await api.bob.post("/api/transactions", json=in_account)).status_code == 404
    own = (await api.bob.post("/api/transactions", json={**in_account, "account_id": None})).json()
    moved = await api.bob.put(f"/api/transactions/{own['id']}", json=in_account)
    assert moved.status_code == 404
    file = {"rows": [{"day": DAY, "description": "Ajeno", "amount_cents": 1}]}
    imported = await api.bob.post(
        "/api/transactions/import", json={**file, "account_id": account["id"]}
    )
    assert imported.status_code == 404
    assert [
        t["account_id"] for t in (await api.bob.get(f"/api/transactions?month={DAY[:7]}")).json()
    ] == [None]
    assert (await api.ada.get("/api/accounts")).json()[0]["imported_until"] is None
    fixed = {
        "name": "Ajeno",
        "amount_cents": 1,
        "start_month": "2026-11",
        "category_id": category["id"],
    }
    assert (await api.bob.post("/api/fixed-expenses", json=fixed)).status_code == 404
    value = f"/api/accounts/{account['id']}/values/{DAY}"
    assert (await api.bob.put(value, json={"value_cents": 1})).status_code == 404
    values = {"values": [{"account_id": account["id"], "value_cents": 1}]}
    assert (await api.bob.put(f"/api/account-values/{DAY}", json=values)).status_code == 404
    assert 1 not in [
        v["value_cents"]
        for v in (await api.ada.get(f"/api/accounts/{account['id']}/values")).json()
    ]
    goal = {"name": "Ajeno", "target_cents": 1, "target_day": DAY, "account_id": account["id"]}
    assert (await api.bob.post("/api/savings-goals", json=goal)).status_code == 404
    own = (await api.bob.post("/api/savings-goals", json={**goal, "account_id": None})).json()
    changed = await api.bob.put(f"/api/savings-goals/{own['id']}", json=goal)
    assert changed.status_code == 404
    assert (await api.bob.get(f"/api/accounts/{account['id']}/values")).status_code == 404
    assert (await api.bob.put(f"/api/habits/{habit['id']}/checks/{DAY}")).status_code == 404
    # The history by range only has the ticks of whoever asks, archived habits included.
    assert (await api.ada.put(f"/api/habits/{habit['id']}/checks/{DAY}")).status_code == 204
    archive = {"name": "De Ada", "archived": True}
    assert (await api.ada.put(f"/api/habits/{habit['id']}", json=archive)).status_code == 204
    assert (await api.bob.get(f"/api/habits/checks?start={DAY}&end={DAY}")).json() == []
    assert len((await api.ada.get(f"/api/habits/checks?start={DAY}&end={DAY}")).json()) == 1
    assert (await api.bob.get("/api/habits?archived=true")).json() == []
    order = {"ids": [habit["id"]]}
    assert (await api.bob.put("/api/habits/order", json=order)).status_code == 404


async def test_a_guided_workouts_key_is_kept_per_user(api: Api) -> None:
    """Two people saving with the same key and start each keep their own (issue 106)."""
    key = str(uuid.uuid4())
    saved = {}
    for name, client in (("ada", api.ada), ("bob", api.bob)):
        routine = (await client.post("/api/routines", json={"name": "Fuerza"})).json()
        workout = {
            "day": DAY,
            "title": f"Guiado de {name}",
            "routine_id": routine["id"],
            "started_at": "2026-11-30T17:05:00Z",
            "client_key": key,
        }
        created = await client.post("/api/workouts", json=workout)
        assert created.status_code == 201, created.text
        saved[name] = created.json()
    assert saved["ada"]["id"] != saved["bob"]["id"]
    # Bob repeating his save gets his own workout back, never ada's.
    workout = {"day": DAY, "title": "Otro", "client_key": key}
    again = (await api.bob.post("/api/workouts", json=workout)).json()
    assert again == saved["bob"]
    for name, client in (("ada", api.ada), ("bob", api.bob)):
        listed = (await client.get(f"/api/workouts?start={DAY}&end={DAY}")).json()
        assert [w["title"] for w in listed] == [f"Guiado de {name}"]


async def test_the_sets_and_progress_of_an_exercise_are_kept_per_user(api: Api) -> None:
    routine = {"name": "Fuerza", "exercises": [{"name": "Press banca"}]}
    ada_routine = (await api.ada.post("/api/routines", json=routine)).json()
    bob_routine = (await api.bob.post("/api/routines", json=routine)).json()
    sets = [{"exercise": "Press banca", "reps": 5, "load_kg": 80}]
    workout = {"day": DAY, "title": "Fuerza", "routine_id": ada_routine["id"], "sets": sets}
    assert (await api.ada.post("/api/workouts", json=workout)).status_code == 201

    # The same exercise, by name, in bob's routine: none of ada's sets.
    [bob_progress] = (await api.bob.get(f"/api/routines/{bob_routine['id']}/progress")).json()
    assert (bob_progress["last"], bob_progress["history"]) == (None, [])
    assert (await api.bob.get(f"/api/routines/{ada_routine['id']}/progress")).status_code == 404
    [ada_progress] = (await api.ada.get(f"/api/routines/{ada_routine['id']}/progress")).json()
    assert ada_progress["last"]["sets"] == [{"reps": 5, "load_kg": 80}]


async def test_per_day_data_is_kept_per_user(api: Api) -> None:
    await api.ada.put(f"/api/measurements/{DAY}", json={"weight_kg": 70})
    await api.ada.put(f"/api/meals/{DAY}/lunch", json={"title": "De Ada"})
    await api.ada.post(f"/api/shopping/{DAY}/extras", json={"name": "De Ada"})
    await api.ada.put("/api/profile", json={"display_name": "Ada"})

    assert (await api.bob.get("/api/measurements")).json() == []
    assert (await api.bob.get(f"/api/meals?start={DAY}&end={DAY}")).json() == []
    assert (await api.bob.get(f"/api/shopping/{DAY}")).json()["extras"] == []
    assert (await api.bob.get("/api/profile")).json()["display_name"] == ""
    assert (await api.bob.delete(f"/api/measurements/{DAY}")).status_code == 404
    assert (await api.bob.get(f"/api/today?date={DAY}")).json()["weight"] is None
    # Someone else's weight and serving never size yours.
    await api.ada.put("/api/profile", json={"display_name": "Ada", "portion_factor": 1.5})
    bob_portion = (await api.bob.get("/api/profile/portion")).json()
    assert (bob_portion["weight_kg"], bob_portion["portion_factor"]) == (None, 1)
    assert "weight" in bob_portion["missing"]
    # Someone else's fixed expenses are not planned in your month.
    await api.ada.post(
        "/api/fixed-expenses",
        json={"name": "De Ada", "amount_cents": 100, "start_month": "2026-11"},
    )
    await api.ada.post(
        "/api/planned-incomes",
        json={"name": "De Ada", "amount_cents": 100, "start_month": "2026-11"},
    )
    spending = (await api.bob.get("/api/finance/summary?month=2026-11")).json()["spending"]
    assert (spending["planned"], spending["planned_cents"]) == ([], 0)
    assert (spending["planned_income"], spending["planned_income_cents"]) == ([], None)
    await api.ada.post(
        "/api/transactions",
        json={"day": DAY, "description": "De Ada", "amount_cents": 100},
    )
    (november,) = [
        m
        for m in (await api.bob.get("/api/finance/year?year=2026")).json()["months"]
        if m["month"] == "2026-11"
    ]
    assert november == {
        "month": "2026-11",
        "spent_cents": None,
        "income_cents": None,
        "planned_cents": None,
        "planned_income_cents": None,
    }
    # Someone else's shared expenses are not in your shared summary, nor their module setting.
    await api.ada.post(
        "/api/transactions",
        json={"day": DAY, "description": "Piso de Ada", "amount_cents": 900, "split_count": 3},
    )
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "shared_expenses": True})
    shared = (await api.bob.get("/api/finance/shared?month=2026-11")).json()
    assert (shared["transactions"], shared["total_cents"], shared["to_collect_cents"]) == ([], 0, 0)
    assert (await api.bob.get("/api/profile")).json()["shared_expenses"] is False
    # An export only carries the caller's data.
    assert (await api.bob.get("/api/export")).json()["meals"] == []
    assert (await api.bob.get("/api/export")).json()["fixed_expenses"] == []
    assert (await api.bob.get("/api/export")).json()["planned_incomes"] == []
    assert (await api.bob.get("/api/export")).json()["savings_goals"] == []
    await api.ada.post("/api/guidelines", json={"title": "De Ada", "starts_on": DAY})
    assert (await api.bob.get("/api/export")).json()["guidelines"] == []


async def test_shopping_sections_and_what_goes_in_them_are_kept_per_user(api: Api) -> None:
    created = (await api.ada.post("/api/shopping-sections", json={"name": "De Ada"})).json()
    section = f"/api/shopping-sections/{created['id']}"
    await api.ada.put(
        "/api/shopping-sections/assignments",
        json={"name": "Café", "section_id": created["id"]},
    )

    bob_sections = (await api.bob.get("/api/shopping-sections")).json()
    assert "De Ada" not in [s["name"] for s in bob_sections]
    assert (await api.bob.put(section, json={"name": "De Bob"})).status_code == 404
    assert (await api.bob.delete(section)).status_code == 404
    # Bob can neither file things in Ada's section nor put it in his order.
    taken = {"name": "Té", "section_id": created["id"]}
    assert (await api.bob.put("/api/shopping-sections/assignments", json=taken)).status_code == 404
    order = {"ids": [created["id"], *[s["id"] for s in bob_sections]]}
    assert (await api.bob.put("/api/shopping-sections/order", json=order)).status_code == 422
    # Ada's "Café" goes in her section, not in Bob's list.
    extra = (await api.bob.post(f"/api/shopping/{DAY}/extras", json={"name": "Café"})).json()
    assert extra["section_id"] is None
    # Nor does Bob's pantry file his "Café" there: neither what he adds nor what he lists.
    kept = await api.bob.post("/api/pantry", json={"name": "Café"})
    assert kept.json()["section_id"] is None
    assert [item["section_id"] for item in (await api.bob.get("/api/pantry")).json()] == [None]
    assert (await api.bob.get("/api/export")).json()["shopping_assignments"] == []
    assert (await api.ada.get(section.rsplit("/", 1)[0])).json()[-1]["name"] == "De Ada"


async def test_menu_templates_and_copies_are_kept_per_user(api: Api) -> None:
    ada_week, next_week = "2026-11-30", "2026-12-07"
    await api.ada.put(f"/api/meals/{ada_week}/lunch", json={"title": "De Ada"})
    body = {"name": "Semana de Ada", "week": ada_week}
    template = (await api.ada.post("/api/menu-templates", json=body)).json()
    path = f"/api/menu-templates/{template['id']}"

    assert (await api.bob.get("/api/menu-templates")).json() == []
    apply = {"week": next_week, "days": [0]}
    assert (await api.bob.post(f"{path}/apply", json=apply)).status_code == 404
    assert (await api.bob.delete(path)).status_code == 404
    # Bob cannot save Ada's week as his template, nor copy it: he only reaches his own meals.
    assert (await api.bob.post("/api/menu-templates", json=body)).status_code == 422
    copy = {"from_week": ada_week, "to_week": next_week, "days": [0]}
    assert (await api.bob.post("/api/meals/copy", json=copy)).json() == {"copied": 0}
    assert (await api.bob.get(f"/api/meals?start={next_week}&end={next_week}")).json() == []
    assert (await api.bob.get("/api/export")).json()["menu_templates"] == []
    # Still there, unchanged, for its owner.
    assert (await api.ada.get("/api/menu-templates")).json() == [template]


async def test_another_user_cannot_see_change_or_delete_a_note(api: Api) -> None:
    note = {"slug": "privada", "title": "Privada", "body": "Solo de Ada."}
    assert (await api.ada.post("/api/notes", json=note)).status_code == 201

    assert (await api.bob.get("/api/notes")).json() == []
    assert (await api.bob.get("/api/notes/privada")).status_code == 404
    assert (await api.bob.put("/api/notes/privada", json=note)).status_code == 404
    assert (await api.bob.delete("/api/notes/privada")).status_code == 404
    assert (await api.bob.get("/api/export")).json()["notes"] == []
    # Still there, unchanged, for its owner.
    assert (await api.ada.get("/api/notes/privada")).json()["body"] == "Solo de Ada."


async def test_the_events_of_an_external_calendar_reach_only_its_owner(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    feed = (
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//t//t//ES\r\nBEGIN:VEVENT\r\n"
        f"UID:privado@enver.test\r\nDTSTAMP:20261001T000000Z\r\nDTSTART;VALUE=DATE:{DAY.replace('-', '')}\r\n"
        "SUMMARY:Privado\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    ).encode()
    monkeypatch.setattr(
        calendars, "transport", httpx.MockTransport(lambda _: httpx.Response(200, content=feed))
    )
    body = {"name": "Privado", "url": "https://calendario.example/privado.ics"}
    assert (await api.ada.post("/api/calendars", json=body)).status_code == 201

    assert (await api.bob.get(f"/api/events?start={DAY}&end={DAY}")).json() == []
    bob_today = (await api.bob.get(f"/api/today?date={DAY}")).json()
    assert (bob_today["events"], bob_today["unavailable_calendars"]) == ([], [])
    # Still there for its owner.
    ada_events = (await api.ada.get(f"/api/events?start={DAY}&end={DAY}")).json()
    assert [event["title"] for event in ada_events] == ["Privado"]


async def test_the_mcp_tools_of_one_person_never_reach_another(api: Api) -> None:
    """Bob's tools see nothing of Ada's, and what they write lands in Bob's account only. A row
    of Ada's answers as one that does not exist."""
    rice = {"name": "Arroz de Ada", "quantity": 80, "unit": "g"}
    recipe = (
        await api.ada.post("/api/recipes", json={"name": "Receta de Ada", "ingredients": [rice]})
    ).json()
    planned = {"name": "Rutina de Ada", "weekdays": [1]}  # DAY is a Monday.
    routine = (await api.ada.post("/api/routines", json=planned)).json()
    await api.ada.post(f"/api/shopping/{DAY}/extras", json={"name": "Extra de Ada"})
    await api.ada.post("/api/categories", json={"name": "Categoría de Ada"})
    note = {"slug": "nota-de-ada", "title": "De Ada", "body": "Solo de Ada."}
    await api.ada.post("/api/notes", json=note)
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "assistant_notes": "Notas de Ada."})
    await api.ada.post("/api/tasks", json={"title": "Tarea de Ada", "due_on": DAY})
    await api.ada.post("/api/events", json={"title": "Cita de Ada", "starts_on": DAY})
    await api.ada.put(f"/api/meals/{DAY}/lunch", json={"recipe_id": recipe["id"]})
    await api.ada.put(f"/api/measurements/{DAY}", json={"weight_kg": 70})
    await api.ada.post(
        "/api/transactions", json={"day": DAY, "description": "Gasto de Ada", "amount_cents": 100}
    )
    await api.ada.post(
        "/api/workouts", json={"day": DAY, "title": "Entreno de Ada", "routine_id": routine["id"]}
    )
    ada_before = {
        path: (await api.ada.get(path)).json()
        for path in (
            f"/api/today?date={DAY}",
            "/api/measurements",
            f"/api/meals?start={DAY}&end={DAY}",
            f"/api/workouts?start={DAY}&end={DAY}",
            "/api/transactions?month=2026-11",
            f"/api/shopping/{DAY}",
        )
    }
    # What Bob must not see is there for Ada.
    ada_day = ada_before[f"/api/today?date={DAY}"]
    assert [routine["name"] for routine in ada_day["routines"]] == ["Rutina de Ada"]
    ada_list = ada_before[f"/api/shopping/{DAY}"]
    assert ada_list["lines"]
    assert ada_list["extras"]
    assert ada_list["groups"]

    day = await use_tool(api.bob, "get_day", {"day": DAY})
    assert (day["events"], day["tasks"], day["meals"], day["weight"]) == ([], [], [], None)
    assert (day["routines"], day["other_workouts"], day["spending"]["spent_cents"]) == ([], [], 0)
    assert (await use_tool(api.bob, "get_menu", {"day": DAY}))["meals"] == []
    shopping = await use_tool(api.bob, "get_shopping_list", {"day": DAY})
    assert (shopping["lines"], shopping["extras"], shopping["groups"]) == ([], [], [])
    assert (await use_tool(api.bob, "search_recipes", {}))["recipes"] == []
    assert (await use_tool(api.bob, "list_routines"))["routines"] == []
    context = await use_tool(api.bob, "get_assistant_notes")
    assert (context["assistant_notes"], context["notes"]) == ("", [])

    # Ada's rows answer exactly as rows that do not exist.
    assert await tool_error(api.bob, "read_note", {"slug": "nota-de-ada"}) == await tool_error(
        api.bob, "read_note", {"slug": "nota-de-nadie"}
    )
    lunch = {"day": DAY, "slot": "lunch"}
    assert await tool_error(
        api.bob, "plan_meal", {**lunch, "recipe_id": recipe["id"]}
    ) == await tool_error(api.bob, "plan_meal", {**lunch, "recipe_id": recipe["id"] + 1000})
    workout = {"day": DAY, "title": "Ajeno"}
    assert await tool_error(
        api.bob, "log_workout", {**workout, "routine_id": routine["id"]}
    ) == await tool_error(api.bob, "log_workout", {**workout, "routine_id": routine["id"] + 1000})
    expense = {"day": DAY, "description": "Ajeno", "amount_cents": 1}
    refused = await tool_error(api.bob, "add_expense", {**expense, "category": "Categoría de Ada"})
    assert "Categoría de Ada" not in refused.split(":", 1)[-1]
    renamed = {"name": "Rutina de Bob", "paused": True}
    assert await tool_error(
        api.bob, "update_routine", {**renamed, "routine_id": routine["id"]}
    ) == await tool_error(
        api.bob, "update_routine", {**renamed, "routine_id": routine["id"] + 1000}
    )

    # What Bob writes on the same day, in the same slot, stays his.
    await use_tool(api.bob, "plan_meal", {**lunch, "title": "Comida de Bob"})
    await use_tool(api.bob, "log_weight", {"day": DAY, "weight_kg": 90})
    await use_tool(api.bob, "add_expense", expense)
    await use_tool(api.bob, "add_task", {"title": "Tarea de Bob", "due_on": DAY})
    await use_tool(api.bob, "add_event", {"title": "Cita de Bob", "starts_on": DAY})
    await use_tool(api.bob, "log_workout", workout)
    await use_tool(api.bob, "create_routine", {"name": "Rutina de Bob"})
    assert [r["name"] for r in (await api.bob.get("/api/routines")).json()] == ["Rutina de Bob"]
    assert (await api.ada.get("/api/routines")).json() == [routine]
    for path, before in ada_before.items():
        assert (await api.ada.get(path)).json() == before, path
    assert (await api.bob.get(f"/api/meals?start={DAY}&end={DAY}")).json()[0]["title"] == (
        "Comida de Bob"
    )


async def test_the_assistant_of_one_person_never_reaches_another(
    api: Api, model: Callable[..., Script]
) -> None:
    """A sentence from Bob reads and writes Bob's account only, and a question the assistant
    asked Ada is Ada's to answer: to Bob it is one that was never asked."""
    today = dt.datetime.now(dt.UTC).date().isoformat()
    recipe = (await api.ada.post("/api/recipes", json={"name": "Receta de Ada"})).json()
    routine = (await api.ada.post("/api/routines", json={"name": "Rutina de Ada"})).json()
    await api.ada.post("/api/tasks", json={"title": "Tarea de Ada", "due_on": today})
    await api.ada.post("/api/events", json={"title": "Cita de Ada", "starts_on": today})
    await api.ada.put(f"/api/meals/{today}/lunch", json={"recipe_id": recipe["id"]})
    await api.ada.put(f"/api/measurements/{today}", json={"weight_kg": 70})
    ada_before = (await api.ada.get("/api/export")).json()

    # Bob's assistant sees nothing of Ada's, and her rows answer as rows that do not exist.
    script = model(
        [call("get_day"), call("get_menu"), call("search_recipes"), call("list_routines")],
        [
            call("plan_meal", slot="dinner", recipe_id=recipe["id"]),
            call("plan_meal", slot="dinner", recipe_id=recipe["id"] + 1000),
            call("log_workout", title="Ajeno", routine_id=routine["id"]),
            call("log_workout", title="Ajeno", routine_id=routine["id"] + 1000),
        ],
        # The same day and slot as Ada's: Bob's are free.
        [
            call("plan_meal", slot="lunch", title="Comida de Bob"),
            call("log_weight", weight_kg=90),
            call("add_task", title="Tarea de Bob", due_on=today),
        ],
        [done("Apuntado.")],
    )
    told = await api.bob.post("/api/assistant", json={"text": "Lo de hoy"})
    assert [change["title"] for change in told.json()["changes"]] == [
        "Comida de Bob",
        "",
        "Tarea de Bob",
    ]
    (day,) = script.returned("get_day")
    assert (day["events"], day["tasks"], day["meals"], day["weight"]) == ([], [], [], None)
    assert script.returned("get_menu")[0]["meals"] == []
    assert script.returned("search_recipes")[0]["recipes"] == []
    assert script.returned("list_routines")[0]["routines"] == []
    hers, nobodys, her_routine, no_routine = script.refused()
    assert hers == nobodys
    assert her_routine == no_routine
    assert "Ada" not in json.dumps(script.requests[-1][0], default=str)
    after = (await api.ada.get("/api/export")).json()
    assert {**after, "exported_at": None} == {**ada_before, "exported_at": None}

    # A question asked to Ada waits for Ada: Bob's answer to it finds nothing, as with any id.
    model([ask("¿Cuánto fue?")])
    asked = (await api.ada.post("/api/assistant", json={"text": "Fruta"})).json()["conversation"]
    script = model([done("No debería llegar.")], [done("Apuntado.")])
    answer = {"text": "12 euros", "conversation": asked}
    bobs = await api.bob.post("/api/assistant", json=answer)
    unknown = await api.bob.post(
        "/api/assistant", json={**answer, "conversation": str(uuid.uuid4())}
    )
    assert bobs.status_code == unknown.status_code == 409
    assert bobs.json() == unknown.json()
    assert script.requests == []
    # Still waiting for her.
    assert (await api.ada.post("/api/assistant", json=answer)).status_code == 200
    assert script.said() == ["Fruta", "12 euros"]


async def test_the_areas_need_credentials(api: Api) -> None:
    for path in (
        "/api/today",
        "/api/tasks",
        "/api/routines",
        "/api/recipes",
        "/api/accounts",
        "/api/notes",
        "/api/calendars",
    ):
        response = await api.ada.get(path, headers={"Authorization": "Bearer nope.nope"})
        assert response.status_code == 401, path


@pytest.fixture
def backups_on(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv(f"{PREFIX}BACKUP_STORAGE", (tmp_path / "copias").as_uri())
    monkeypatch.setenv(f"{PREFIX}BACKUP_KEY", Fernet.generate_key().decode())
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.mark.usefixtures("backups_on")
async def test_another_user_cannot_see_or_restore_a_backup(api: Api, db_url: str) -> None:
    await api.ada.post("/api/tasks", json={"title": "De Ada"})
    await api.bob.post("/api/tasks", json={"title": "De Bob"})
    async with connect(db_url) as conn:
        ada = await conn.fetchval("SELECT id FROM users WHERE email = 'ada@example.com'")
        await TASKS["back_up_account"](conn, {"user_id": ada})
    (copy,) = (await api.ada.get("/api/backups")).json()["backups"]

    assert (await api.bob.get("/api/backups")).json()["backups"] == []
    assert (await api.bob.post(f"/api/backups/{copy['id']}/restore")).status_code == 404
    # Bob's account is untouched, and ada's copy is still hers.
    assert [task["title"] for task in (await api.bob.get("/api/tasks")).json()] == ["De Bob"]
    assert (await api.ada.get("/api/backups")).json()["backups"] == [copy]


async def test_another_user_cannot_mark_a_task_done(api: Api) -> None:
    body = {"title": "De Ada", "due_on": DAY, "repeat": "weekly"}
    task = (await api.ada.post("/api/tasks", json=body)).json()
    refused = await api.bob.put(f"/api/tasks/{task['id']}/done", json={"done": True})
    assert refused.status_code == 404
    # Still open, and its next was brought to nobody.
    assert [t["done"] for t in (await api.ada.get("/api/tasks?state=all")).json()] == [False]
    assert (await api.bob.get("/api/tasks?state=all")).json() == []


async def test_imported_movements_belong_only_to_who_imports_them(api: Api) -> None:
    csv = "Fecha;Concepto;Importe\n30/11/2026;Importada;-1,00\n"
    preview = await api.ada.post("/api/transactions/import/preview", json={"text": csv})
    rows = preview.json()["rows"]
    assert (await api.ada.post("/api/transactions/import", json={"rows": rows})).status_code == 201

    assert (await api.bob.get("/api/transactions?month=2026-11")).json() == []
    # And bob's preview does not see ada's movement as a duplicate of his.
    (row,) = (await api.bob.post("/api/transactions/import/preview", json={"text": csv})).json()[
        "rows"
    ]
    assert row["duplicate"] is False
    (saved,) = (await api.ada.get("/api/transactions?month=2026-11")).json()
    assert saved["source"] == "csv"


async def test_another_person_cannot_move_cancel_or_read_an_occurrence(api: Api) -> None:
    weekly = {"title": "Privado", "starts_on": "2026-03-23", "repeat": "weekly"}
    series = (await api.ada.post("/api/events", json=weekly)).json()
    path = f"/api/events/{series['id']}/occurrences/2026-03-30"
    assert (await api.bob.put(path, json={"starts_on": "2026-04-01"})).status_code == 404
    assert (await api.bob.delete(path)).status_code == 404
    assert (await api.bob.get(f"/api/events/{series['id']}")).status_code == 404
    assert (await api.bob.get("/api/events?start=2026-03-01&end=2026-04-30")).json() == []
    mine = await api.ada.get("/api/events?start=2026-03-30&end=2026-03-30")
    assert len(mine.json()) == 1


async def test_the_living_pantry_only_reaches_ones_own_pantry_and_meals(api: Api) -> None:
    rice = (await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200})).json()
    recipe = (
        await api.ada.post(
            "/api/recipes",
            json={"name": "Arroz", "ingredients": [{"name": "Arroz", "quantity": 80}]},
        )
    ).json()
    meal = (await api.ada.put(f"/api/meals/{DAY}/lunch", json={"recipe_id": recipe["id"]})).json()
    await api.ada.put("/api/pantry/review", json={})

    # Bob's purchase goes into his own pantry, never Ada's item of the same name.
    await api.bob.post("/api/pantry/restock", json={"name": "Arroz", "quantity": 500})
    # He can neither preview nor take Ada's meal from any pantry, nor review her items.
    assert (await api.bob.get(f"/api/pantry/use?meal_id={meal['id']}")).status_code == 404
    assert (
        await api.bob.post("/api/pantry/use", json={"meal_ids": [meal["id"]]})
    ).status_code == 404
    review = {"items": [{"id": rice["id"], "quantity": 0}]}
    assert (await api.bob.put("/api/pantry/review", json=review)).status_code == 404

    assert [i["quantity"] for i in (await api.ada.get("/api/pantry")).json()] == [200]
    assert [i["quantity"] for i in (await api.bob.get("/api/pantry")).json()] == [500]
    assert (await api.bob.get("/api/pantry/review")).json() == {"reviewed_at": None}
    assert (await api.ada.get("/api/pantry/review")).json()["reviewed_at"] is not None
