"""Copying the menu between weeks, and the templates of a week ("Semana A")."""

import datetime as dt

from .conftest import Api

MONDAY = dt.date(2026, 11, 30)
TWO_WEEKS_AGO = MONDAY - dt.timedelta(days=14)
NEXT_WEEK = MONDAY + dt.timedelta(days=7)


def day(week: dt.date, offset: int = 0) -> str:
    return (week + dt.timedelta(days=offset)).isoformat()


async def week_of(api: Api, monday: dt.date, who: str = "ada") -> list[dict[str, object]]:
    client = api.ada if who == "ada" else api.bob
    return (await client.get(f"/api/meals?start={monday}&end={day(monday, 6)}")).json()


def plan(meals: list[dict[str, object]]) -> set[tuple[object, ...]]:
    """What a week's menu says, without ids: day, slot, recipe or text, servings and the tick."""
    return {
        (m["day"], m["slot"], m["recipe_id"], m["title"], m["servings"], m["prepared"])
        for m in meals
    }


async def plan_two_weeks_ago(api: Api) -> dict[str, object]:
    recipe = (
        await api.ada.post("/api/recipes", json={"name": "Lentejas", "meal_types": ["lunch"]})
    ).json()
    meals = {
        (0, "lunch"): {"recipe_id": recipe["id"], "servings": 2, "prepared": True},
        (0, "dinner"): {"title": "Cena fuera"},
        (2, "lunch"): {"recipe_id": recipe["id"], "note": "Con arroz"},
    }
    for (offset, slot), meal in meals.items():
        saved = await api.ada.put(f"/api/meals/{day(TWO_WEEKS_AGO, offset)}/{slot}", json=meal)
        assert saved.status_code == 200
    return recipe


async def test_copies_the_chosen_days_of_another_week_unprepared(api: Api) -> None:
    recipe = await plan_two_weeks_ago(api)
    copy = {"from_week": str(TWO_WEEKS_AGO), "to_week": str(MONDAY), "days": [0]}
    copied = await api.ada.post("/api/meals/copy", json=copy)
    assert copied.status_code == 200
    assert copied.json() == {"copied": 2}
    assert plan(await week_of(api, MONDAY)) == {
        (day(MONDAY), "lunch", recipe["id"], "", 2, False),
        (day(MONDAY), "dinner", None, "Cena fuera", 1, False),
    }
    # The origin is not touched.
    assert len(await week_of(api, TWO_WEEKS_AGO)) == 3


async def test_copies_to_the_next_week_keeping_notes(api: Api) -> None:
    await plan_two_weeks_ago(api)
    week = TWO_WEEKS_AGO + dt.timedelta(days=7)
    copy = {"from_week": str(TWO_WEEKS_AGO), "to_week": str(week), "days": [0, 2, 5]}
    assert (await api.ada.post("/api/meals/copy", json=copy)).json() == {"copied": 3}
    copied = await week_of(api, week)
    assert [m["prepared"] for m in copied] == [False, False, False]
    assert next(m for m in copied if m["day"] == day(week, 2))["note"] == "Con arroz"


async def test_asks_before_overwriting_and_a_refusal_changes_nothing(api: Api) -> None:
    await plan_two_weeks_ago(api)
    mine = {"title": "Tortilla"}
    assert (await api.ada.put(f"/api/meals/{day(MONDAY)}/lunch", json=mine)).status_code == 200
    # Another slot of the same day: nothing would replace it, so it does not count as a clash.
    assert (await api.ada.put(f"/api/meals/{day(MONDAY)}/snack", json=mine)).status_code == 200
    before = plan(await week_of(api, MONDAY))

    copy = {"from_week": str(TWO_WEEKS_AGO), "to_week": str(MONDAY), "days": [0, 2]}
    refused = await api.ada.post("/api/meals/copy", json=copy)
    assert refused.status_code == 409
    assert plan(await week_of(api, MONDAY)) == before

    replaced = await api.ada.post("/api/meals/copy", json={**copy, "replace": True})
    assert replaced.json() == {"copied": 3}
    after = {(m["day"], m["slot"]): m for m in await week_of(api, MONDAY)}
    assert after[(day(MONDAY), "lunch")]["recipe_name"] == "Lentejas"
    assert after[(day(MONDAY), "snack")]["title"] == "Tortilla"


async def test_a_copy_needs_two_different_mondays_and_some_days(api: Api) -> None:
    bad = [
        {"from_week": day(MONDAY, 1), "to_week": str(NEXT_WEEK), "days": [0]},
        {"from_week": str(MONDAY), "to_week": day(NEXT_WEEK, 3), "days": [0]},
        {"from_week": str(MONDAY), "to_week": str(MONDAY), "days": [0]},
        {"from_week": str(MONDAY), "to_week": str(NEXT_WEEK), "days": []},
        {"from_week": str(MONDAY), "to_week": str(NEXT_WEEK), "days": [7]},
    ]
    for body in bad:
        assert (await api.ada.post("/api/meals/copy", json=body)).status_code == 422, body


async def test_a_week_saved_as_a_template_is_applied_to_another_and_deleted(api: Api) -> None:
    recipe = await plan_two_weeks_ago(api)
    saved = await api.ada.post(
        "/api/menu-templates", json={"name": "  Semana   A ", "week": str(TWO_WEEKS_AGO)}
    )
    assert saved.status_code == 201
    template = saved.json()
    assert template["name"] == "Semana A"
    assert [(m["weekday"], m["slot"], m["recipe_name"], m["title"]) for m in template["meals"]] == [
        (0, "lunch", "Lentejas", ""),
        (0, "dinner", None, "Cena fuera"),
        (2, "lunch", "Lentejas", ""),
    ]
    assert (await api.ada.get("/api/menu-templates")).json() == [template]

    path = f"/api/menu-templates/{template['id']}"
    applied = await api.ada.post(f"{path}/apply", json={"week": str(NEXT_WEEK), "days": [0, 2]})
    assert applied.json() == {"copied": 3}
    assert plan(await week_of(api, NEXT_WEEK)) == {
        (day(NEXT_WEEK), "lunch", recipe["id"], "", 2, False),
        (day(NEXT_WEEK), "dinner", None, "Cena fuera", 1, False),
        (day(NEXT_WEEK, 2), "lunch", recipe["id"], "", 1, False),
    }
    # Applying it again would replace those meals: it asks first.
    again = await api.ada.post(f"{path}/apply", json={"week": str(NEXT_WEEK), "days": [2]})
    assert again.status_code == 409
    forced = {"week": str(NEXT_WEEK), "days": [2], "replace": True}
    assert (await api.ada.post(f"{path}/apply", json=forced)).json() == {"copied": 1}

    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.get("/api/menu-templates")).json() == []
    # The weeks it was applied to keep their meals.
    assert len(await week_of(api, NEXT_WEEK)) == 3


async def test_a_template_needs_a_free_name_and_a_planned_week(api: Api) -> None:
    await plan_two_weeks_ago(api)
    body = {"name": "Semana A", "week": str(TWO_WEEKS_AGO)}
    assert (await api.ada.post("/api/menu-templates", json=body)).status_code == 201
    taken = {**body, "name": "semana a"}
    assert (await api.ada.post("/api/menu-templates", json=taken)).status_code == 409
    empty = {"name": "Vacía", "week": str(NEXT_WEEK)}
    assert (await api.ada.post("/api/menu-templates", json=empty)).status_code == 422
    blank = {"name": "   ", "week": str(TWO_WEEKS_AGO)}
    assert (await api.ada.post("/api/menu-templates", json=blank)).status_code == 422
    not_monday = {"name": "Semana B", "week": day(TWO_WEEKS_AGO, 1)}
    assert (await api.ada.post("/api/menu-templates", json=not_monday)).status_code == 422


async def test_a_template_keeps_the_name_of_a_deleted_recipe(api: Api) -> None:
    recipe = await plan_two_weeks_ago(api)
    body = {"name": "Semana A", "week": str(TWO_WEEKS_AGO)}
    template = (await api.ada.post("/api/menu-templates", json=body)).json()
    assert (await api.ada.delete(f"/api/recipes/{recipe['id']}")).status_code == 204
    [kept] = (await api.ada.get("/api/menu-templates")).json()
    assert [(m["recipe_id"], m["title"]) for m in kept["meals"]] == [
        (None, "Lentejas"),
        (None, "Cena fuera"),
        (None, "Lentejas"),
    ]
    applied = await api.ada.post(
        f"/api/menu-templates/{template['id']}/apply", json={"week": str(MONDAY), "days": [0]}
    )
    assert applied.json() == {"copied": 2}
