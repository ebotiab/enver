"""A whole account as one document: export, import, the demo data and the CLI around them."""

import asyncio
import datetime as dt
import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

from enver.api.backup import Backup
from enver.cli import app as cli
from enver.demo import demo_backup

from .conftest import Api

TODAY = dt.date(2026, 11, 30)


def without_volatile(document: dict[str, object]) -> dict[str, object]:
    """An export without what differs between two accounts with the same data: ids and time."""
    text = json.dumps({**document, "exported_at": None})
    comparable = json.loads(text)
    for section, key in (
        ("routines", "id"),
        ("recipes", "id"),
        ("categories", "id"),
        ("accounts", "id"),
        ("shopping_sections", "id"),
    ):
        for row in comparable[section]:
            row.pop(key)
    for section, key in (
        ("workouts", "routine_id"),
        ("meals", "recipe_id"),
        ("transactions", "category_id"),
        ("transactions", "account_id"),
        ("fixed_expenses", "category_id"),
        ("savings_goals", "account_id"),
        ("shopping_assignments", "section_id"),
    ):
        for row in comparable[section]:
            row[key] = row[key] is not None
    for guideline in comparable["guidelines"]:
        guideline["routine_ids"] = len(guideline["routine_ids"])
    for template in comparable["menu_templates"]:
        for meal in template["meals"]:
            meal["recipe_id"] = meal["recipe_id"] is not None
    return comparable


async def test_an_export_imported_into_another_account_is_the_same_data(api: Api) -> None:
    demo = demo_backup(TODAY).model_dump(mode="json")
    imported = await api.ada.post("/api/import", json=demo)
    assert imported.status_code == 200
    assert imported.json()["imported"]["recipes"] == 8

    exported = (await api.ada.get("/api/export")).json()
    assert (await api.bob.post("/api/import?replace=true", json=exported)).status_code == 200
    copied = (await api.bob.get("/api/export")).json()
    assert without_volatile(copied) == without_volatile(exported)
    assert copied["profile"]["assistant_notes"] == demo["profile"]["assistant_notes"] != ""
    # Habits travel with their weekdays and whether they are archived.
    assert copied["habits"] == demo["habits"]
    # The demo links some exercises to the catalog, and leaves others to be linked by hand.
    links = [e["catalog_id"] for r in copied["routines"] for e in r["exercises"]]
    assert links == [e["catalog_id"] for r in demo["routines"] for e in r["exercises"]]
    assert None in links
    assert len([link for link in links if link]) >= 5
    assert {h["name"]: h["weekdays"] for h in copied["habits"]}["Estirar al levantarse"] == [
        1,
        2,
        3,
        4,
        5,
    ]
    assert [h["name"] for h in copied["habits"] if h["archived"]] == ["Meditar 10 minutos"]
    assert (await api.bob.get("/api/profile")).json()["assistant_notes"] != ""
    assert copied["notes"] == demo["notes"] != []
    # Workouts travel with the sets done in them, in their order.
    demo_sets = [w["sets"] for w in demo["workouts"]]
    assert [w["sets"] for w in exported["workouts"]] == [w["sets"] for w in copied["workouts"]]
    assert sorted(map(str, demo_sets)) == sorted(str(w["sets"]) for w in copied["workouts"])
    assert any(demo_sets)
    assert len(copied["fixed_expenses"]) == len(demo["fixed_expenses"]) > 0
    assert copied["planned_incomes"] == demo["planned_incomes"] != []
    assert len(copied["savings_goals"]) == len(demo["savings_goals"]) > 0
    # Guidelines come with their routines, bob's own.
    assert len(copied["guidelines"]) == len(demo["guidelines"]) > 0
    bob_routines = {r["id"] for r in (await api.bob.get("/api/routines")).json()}
    guidelines = (await api.bob.get("/api/guidelines")).json()
    assert {i for g in guidelines for i in g["routine_ids"]} <= bob_routines
    assert {g["state"] for g in guidelines} == {"current", "past"}
    accounts = {account["id"] for account in (await api.bob.get("/api/accounts")).json()}
    goals = (await api.bob.get("/api/savings-goals")).json()
    assert {g["account_id"] for g in goals if g["account_id"]} <= accounts
    assert any(g["account_id"] for g in goals)
    # Imported movements keep their account, bob's own, and it says up to when.
    current = next(a for a in copied["accounts"] if a["name"] == "Cuenta corriente")
    linked = {
        t["account_id"]
        for t in copied["transactions"]
        if t["source"] == "csv" and t["kind"] != "investment"
    }
    assert linked == {current["id"]}
    assert current["id"] in accounts
    listed = (await api.bob.get("/api/accounts")).json()
    # What was invested points to the fund it went into, bob's own, which says how much it is.
    fund = next(a for a in copied["accounts"] if a["name"] == "Fondo indexado global")
    invested = [t for t in copied["transactions"] if t["account_id"] == fund["id"]]
    assert invested
    assert {t["kind"] for t in invested} == {"investment"}
    assert [a["contributed_cents"] for a in listed if a["id"] == fund["id"]] == [
        sum(t["amount_cents"] for t in invested)
    ]
    assert [a["imported_until"] is not None for a in listed if a["id"] == current["id"]] == [True]
    assert all(
        t["account_id"] is None
        for t in copied["transactions"]
        if t["source"] != "csv" and t["kind"] != "investment"
    )
    assert (await api.bob.get("/api/notes/como-trabajo")).json()["body"] == demo["notes"][0]["body"]
    # References are remapped, not copied: bob's meals point to bob's recipes.
    recipes = {recipe["id"] for recipe in (await api.bob.get("/api/recipes")).json()}
    week = f"start={TODAY}&end={TODAY + dt.timedelta(days=6)}"
    meals = (await api.bob.get(f"/api/meals?{week}")).json()
    assert {meal["recipe_id"] for meal in meals if meal["recipe_id"]} <= recipes
    categories = {category["id"] for category in (await api.bob.get("/api/categories")).json()}
    fixed = (await api.bob.get("/api/fixed-expenses")).json()
    assert {f["category_id"] for f in fixed if f["category_id"]} <= categories
    assert any(f["category_id"] for f in fixed)
    assert any(meal["recipe_name"] == "Lentejas con verduras" for meal in meals)
    # Templates come too, pointing to bob's recipes.
    templates = (await api.bob.get("/api/menu-templates")).json()
    assert [t["name"] for t in templates] == ["Semana A", "Semana B"]
    template_recipes = {m["recipe_id"] for t in templates for m in t["meals"] if m["recipe_id"]}
    assert template_recipes
    assert template_recipes <= recipes


async def test_replace_empties_the_account_first_and_merge_does_not(api: Api) -> None:
    await api.ada.post("/api/tasks", json={"title": "Antes"})
    document = {"tasks": [{"title": "Importada"}], "pantry": [{"name": "Arroz", "quantity": 1}]}

    assert (await api.ada.post("/api/import", json=document)).status_code == 200
    assert (await api.ada.post("/api/import", json=document)).status_code == 200
    titles = [task["title"] for task in (await api.ada.get("/api/tasks")).json()]
    assert sorted(titles) == ["Antes", "Importada", "Importada"]
    # Where only one row can exist, merging updates it instead of failing.
    assert len((await api.ada.get("/api/pantry")).json()) == 1

    assert (await api.ada.post("/api/import?replace=true", json=document)).status_code == 200
    assert [task["title"] for task in (await api.ada.get("/api/tasks")).json()] == ["Importada"]
    assert (await api.ada.get("/api/export")).json()["categories"] == []


async def test_fixed_expenses_travel_with_their_category(api: Api) -> None:
    document = {
        "categories": [{"id": 7, "name": "Deporte"}],
        "fixed_expenses": [
            {
                "name": "Gimnasio",
                "amount_cents": 3_500,
                "category_id": 7,
                "frequency": "yearly",
                "start_month": "2026-09",
                "end_month": "2028-09",
            }
        ],
    }
    imported = await api.ada.post("/api/import", json=document)
    assert imported.json()["imported"]["fixed_expenses"] == 1
    (category,) = [
        c for c in (await api.ada.get("/api/categories")).json() if c["name"] == "Deporte"
    ]
    (expense,) = (await api.ada.get("/api/fixed-expenses")).json()
    assert expense == {
        **document["fixed_expenses"][0],
        "category_id": category["id"],
        "id": expense["id"],
    }
    assert (await api.ada.get("/api/export")).json()["fixed_expenses"] == [
        {**document["fixed_expenses"][0], "category_id": category["id"]}
    ]
    # Replacing the account empties them too.
    assert (await api.ada.post("/api/import?replace=true", json={})).status_code == 200
    assert (await api.ada.get("/api/fixed-expenses")).json() == []


async def test_planned_income_travels_in_the_backup(api: Api) -> None:
    income = {
        "name": "Paga extra",
        "amount_cents": 120_000,
        "frequency": "yearly",
        "start_month": "2026-06",
        "end_month": None,
    }
    imported = await api.ada.post("/api/import", json={"planned_incomes": [income]})
    assert imported.json()["imported"]["planned_incomes"] == 1
    (saved,) = (await api.ada.get("/api/planned-incomes")).json()
    assert saved == {**income, "id": saved["id"]}
    assert (await api.ada.get("/api/export")).json()["planned_incomes"] == [income]
    assert (await api.ada.post("/api/import?replace=true", json={})).status_code == 200
    assert (await api.ada.get("/api/planned-incomes")).json() == []


async def test_merging_a_note_replaces_the_one_with_its_slug(api: Api) -> None:
    await api.ada.post("/api/notes", json={"slug": "plan", "title": "Plan", "body": "Viejo"})
    await api.ada.post("/api/notes", json={"slug": "otra", "title": "Otra"})
    document = {"notes": [{"slug": "plan", "title": "Plan nuevo", "body": "Nuevo"}]}

    assert (await api.ada.post("/api/import", json=document)).json()["imported"]["notes"] == 1
    assert (await api.ada.get("/api/notes/plan")).json()["body"] == "Nuevo"
    assert len((await api.ada.get("/api/notes")).json()) == 2
    assert (await api.ada.post("/api/import?replace=true", json=document)).status_code == 200
    assert [n["slug"] for n in (await api.ada.get("/api/notes")).json()] == ["plan"]


async def test_an_invalid_document_changes_nothing(api: Api) -> None:
    await api.ada.post("/api/tasks", json={"title": "Antes"})
    broken = {"tasks": [{"title": "Nueva"}], "transactions": [{"day": "2026-11-30"}]}
    assert (await api.ada.post("/api/import?replace=true", json=broken)).status_code == 422
    assert (await api.ada.post("/api/import", json={"version": 2})).status_code == 422
    assert [task["title"] for task in (await api.ada.get("/api/tasks")).json()] == ["Antes"]


def test_the_demo_is_made_up_and_dated_around_today() -> None:
    demo = demo_backup(TODAY)
    assert demo.profile is not None
    assert demo.profile.display_name == "Alex"
    assert {meal.day for meal in demo.meals} == {TODAY + dt.timedelta(days=n) for n in range(5)}
    assert max(t.day for t in demo.transactions) == TODAY
    assert Backup.model_validate_json(demo.model_dump_json()) == demo


@pytest.mark.usefixtures("api")
async def test_the_cli_fills_exports_and_imports_an_account(tmp_path: Path) -> None:
    runner = CliRunner()
    backup = tmp_path / "backup.json"

    def run(*args: str) -> str:
        result = runner.invoke(cli, list(args))
        assert result.exit_code == 0, result.output
        return result.output

    # The CLI opens its own connection and event loop: run it off the test's loop.
    assert "8 recipes" in await asyncio.to_thread(run, "data", "demo", "--email", "ada@example.com")
    await asyncio.to_thread(run, "data", "export", "--email", "ada@example.com", "-o", str(backup))
    assert json.loads(backup.read_text())["profile"]["display_name"] == "Alex"
    output = await asyncio.to_thread(
        run, "data", "import", "--email", "bob@example.com", "--replace", str(backup)
    )
    assert "8 recipes" in output
    missing = await asyncio.to_thread(
        runner.invoke, cli, ["data", "demo", "--email", "nobody@example.com"]
    )
    assert missing.exit_code == 1


async def test_savings_goals_travel_with_their_account(api: Api) -> None:
    document = {
        "accounts": [
            {"id": 3, "name": "Colchón", "values": [{"day": "2026-01-01", "value_cents": 7}]}
        ],
        "savings_goals": [
            {"name": "Reserva", "target_cents": 100, "target_day": "2027-01-01", "account_id": 3},
            {"name": "A mano", "target_cents": 50, "target_day": "2027-01-01", "saved_cents": 20},
        ],
    }
    imported = await api.ada.post("/api/import", json=document)
    assert imported.json()["imported"]["savings_goals"] == 2
    (account,) = (await api.ada.get("/api/accounts")).json()
    reserve, by_hand = sorted(
        (await api.ada.get("/api/savings-goals")).json(), key=lambda g: g["name"]
    )[::-1]
    assert (reserve["account_id"], reserve["current_cents"]) == (account["id"], 7)
    assert (by_hand["account_id"], by_hand["current_cents"]) == (None, 20)
    exported = (await api.ada.get("/api/export")).json()
    assert [g["account_id"] for g in exported["savings_goals"]] == [
        exported["accounts"][0]["id"],
        None,
    ]
    assert (await api.ada.post("/api/import?replace=true", json={})).status_code == 200
    assert (await api.ada.get("/api/savings-goals")).json() == []


async def test_a_repeating_task_travels_with_the_day_it_repeats_on(api: Api) -> None:
    january = (
        await api.ada.post(
            "/api/tasks",
            json={"title": "Recibo", "due_on": "2027-01-31", "repeat": "monthly"},
        )
    ).json()
    await api.ada.put(f"/api/tasks/{january['id']}", json={**january, "done": True})
    exported = (await api.ada.get("/api/export")).json()
    assert {(t["due_on"], t["repeat"], t["repeat_day"]) for t in exported["tasks"]} == {
        ("2027-01-31", "monthly", 31),
        ("2027-02-28", "monthly", 31),
    }
    assert exported["tasks"][1]["follows"] == 0
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    [february] = (await api.bob.get("/api/tasks")).json()
    await api.bob.put(f"/api/tasks/{february['id']}", json={**february, "done": True})
    assert [t["due_on"] for t in (await api.bob.get("/api/tasks")).json()] == ["2027-03-31"]


async def test_a_restored_task_still_takes_its_next_back_when_unticked(api: Api) -> None:
    january = (
        await api.ada.post(
            "/api/tasks", json={"title": "Recibo", "due_on": "2027-01-31", "repeat": "monthly"}
        )
    ).json()
    await api.ada.put(f"/api/tasks/{january['id']}", json={**january, "done": True})
    exported = (await api.ada.get("/api/export")).json()
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    [restored] = (await api.bob.get("/api/tasks?state=done")).json()
    reopened = (
        await api.bob.put(f"/api/tasks/{restored['id']}", json={**restored, "done": False})
    ).json()
    assert [t["due_on"] for t in (await api.bob.get("/api/tasks")).json()] == ["2027-01-31"]
    await api.bob.put(f"/api/tasks/{reopened['id']}", json={**reopened, "done": True})
    assert [t["due_on"] for t in (await api.bob.get("/api/tasks")).json()] == ["2027-02-28"]


async def test_a_task_can_only_follow_an_earlier_one_once(api: Api) -> None:
    for follows in ([None, 1], [None, 0, 0], [None, 5]):
        tasks = [{"title": f"T{i}", "follows": f} for i, f in enumerate(follows)]
        refused = await api.ada.post("/api/import", json={"tasks": tasks})
        assert refused.status_code == 422, follows


async def test_a_repeating_event_travels_with_its_moved_and_cancelled_days(api: Api) -> None:
    series = (
        await api.ada.post(
            "/api/events",
            json={
                "title": "Fisio",
                "starts_on": "2026-03-23",
                "start_time": "18:30",
                "repeat": "weekly",
                "repeat_until": "2026-04-20",
            },
        )
    ).json()
    base = f"/api/events/{series['id']}/occurrences"
    await api.ada.delete(f"{base}/2026-03-30")
    await api.ada.put(f"{base}/2026-04-06", json={"starts_on": "2026-04-07", "start_time": "10:00"})
    exported = (await api.ada.get("/api/export")).json()
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    listed = (await api.bob.get("/api/events?start=2026-03-01&end=2026-05-31")).json()
    assert [(e["starts_on"], e["start_time"]) for e in listed] == [
        ("2026-03-23", "18:30:00"),
        ("2026-04-07", "10:00:00"),
        ("2026-04-13", "18:30:00"),
        ("2026-04-20", "18:30:00"),
    ]


async def test_an_occurrence_is_changed_only_once_in_a_document(api: Api) -> None:
    change = {"occurs_on": "2026-03-30", "cancelled": True}
    event = {"title": "Fisio", "starts_on": "2026-03-23", "repeat": "weekly"}
    twice = {"events": [{**event, "changes": [change, change]}]}
    assert (await api.ada.post("/api/import", json=twice)).status_code == 422


async def test_a_moved_occurrence_in_a_document_is_checked_like_one_moved_by_hand(api: Api) -> None:
    event = {"title": "Fisio", "starts_on": "2026-03-23", "repeat": "weekly"}
    for change in (
        {"occurs_on": "2026-03-30", "starts_on": "2026-03-31", "end_time": "10:00"},
        {"occurs_on": "2026-03-30", "starts_on": "2026-04-02", "ends_on": "2026-04-01"},
        {"occurs_on": "2026-03-30"},
    ):
        document = {"events": [{**event, "changes": [change]}]}
        assert (await api.ada.post("/api/import", json=document)).status_code == 422, change


async def test_the_last_pantry_review_travels_in_the_backup(api: Api) -> None:
    await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200, "unit": "g"})
    reviewed = (await api.ada.put("/api/pantry/review", json={})).json()["reviewed_at"]
    exported = (await api.ada.get("/api/export")).json()
    assert exported["pantry_reviewed_at"] is not None
    assert (await api.bob.post("/api/import?replace=true", json=exported)).status_code == 200
    assert (await api.bob.get("/api/pantry/review")).json() == {"reviewed_at": reviewed}
    # Replacing with a document that has none forgets it.
    assert (await api.bob.post("/api/import?replace=true", json={})).status_code == 200
    assert (await api.bob.get("/api/pantry/review")).json() == {"reviewed_at": None}
