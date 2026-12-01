"""The living pantry (issue 11): what shopping adds, what cooking takes, and the review.

The rules alone first, then the routes against a real PostgreSQL.
"""

import datetime as dt
from decimal import Decimal

import pytest

from enver.pantry import pantry_use, restocked
from enver.shopping import Need, Stock

from .conftest import Api

MONDAY = dt.date(2026, 11, 30)


def need(name: str, quantity: str | None, unit: str = "g", recipe: str = "Lentejas") -> Need:
    return Need(name, unit, None if quantity is None else Decimal(quantity), recipe)


def stock(name: str, quantity: str | None, unit: str = "g") -> Stock:
    return Stock(name, unit, None if quantity is None else Decimal(quantity))


# The rules -----------------------------------------------------------------------------------


def test_cooking_takes_what_the_meal_needs_in_the_same_unit() -> None:
    [use] = pantry_use([need("Arroz", "160")], [stock("arroz", "500")])
    assert (use.status, use.quantity, use.in_pantry, use.left) == (
        "used",
        Decimal(160),
        Decimal(500),
        Decimal(340),
    )


def test_meals_that_share_an_ingredient_take_it_together() -> None:
    [use] = pantry_use(
        [need("Arroz", "160"), need("arroz ", "80", recipe="Paella")], [stock("Arroz", "500")]
    )
    assert (use.quantity, use.left, use.recipes) == (
        Decimal(240),
        Decimal(260),
        ["Lentejas", "Paella"],
    )


def test_a_quantity_never_goes_below_zero() -> None:
    [use] = pantry_use([need("Arroz", "160")], [stock("Arroz", "100")])
    assert (use.status, use.left) == ("used", Decimal(0))


def test_another_unit_is_never_converted_nor_touched() -> None:
    [use] = pantry_use([need("Leche", "200", "ml")], [stock("Leche", "1", "l")])
    assert (use.status, use.in_pantry, use.left) == ("other_unit", None, None)


def test_what_is_not_in_the_pantry_is_listed_untouched() -> None:
    [use] = pantry_use([need("Azafrán", "1", "sobre")], [stock("Arroz", "500")])
    assert (use.status, use.left) == ("missing", None)


def test_an_amount_that_was_never_given_is_never_reduced() -> None:
    [use] = pantry_use([need("Aceite", "15", "ml")], [stock("Aceite", None, "ml")])
    assert (use.status, use.left) == ("unmeasured", None)


def test_an_ingredient_to_taste_takes_nothing() -> None:
    [use] = pantry_use([need("Sal", None)], [stock("Sal", "500")])
    assert (use.status, use.in_pantry, use.left) == ("to_taste", Decimal(500), None)


def test_what_the_pantry_gives_comes_first() -> None:
    uses = pantry_use(
        [need("Azafrán", "1", "sobre"), need("Zanahoria", "100"), need("Arroz", "160")],
        [stock("Zanahoria", "300"), stock("Arroz", "500")],
    )
    assert [use.name for use in uses] == ["Arroz", "Zanahoria", "Azafrán"]


def test_buying_adds_to_the_same_unit() -> None:
    assert restocked(Decimal(200), Decimal(300)) == Decimal(500)


def test_buying_never_invents_an_amount() -> None:
    # "There is some" plus 300 g: how much there was is unknown, so it stays "there is some".
    assert restocked(None, Decimal(300)) is None
    # Bought without an amount: what was written stays.
    assert restocked(Decimal(200), None) == Decimal(200)


# The routes ----------------------------------------------------------------------------------


async def pantry(api: Api) -> dict[tuple[str, str], float | None]:
    return {
        (item["name"], item["unit"]): item["quantity"]
        for item in (await api.ada.get("/api/pantry")).json()
    }


async def test_accepting_a_bought_line_adds_its_amount_in_the_same_unit(api: Api) -> None:
    await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200, "unit": "g"})
    added = await api.ada.post(
        "/api/pantry/restock", json={"name": "arroz", "unit": "g", "quantity": 300}
    )
    assert added.status_code == 200
    assert (added.json()["name"], added.json()["quantity"]) == ("Arroz", 500)
    # Another unit is another item: never converted.
    await api.ada.post("/api/pantry/restock", json={"name": "Arroz", "unit": "kg", "quantity": 1})
    # Something new comes in with what was bought; without an amount, as "there is some".
    await api.ada.post(
        "/api/pantry/restock", json={"name": "Perejil", "unit": "", "quantity": None}
    )
    assert await pantry(api) == {("Arroz", "g"): 500, ("Arroz", "kg"): 1, ("Perejil", ""): None}


async def test_buying_more_of_something_without_an_amount_keeps_it_without_one(api: Api) -> None:
    await api.ada.post("/api/pantry", json={"name": "Aceite", "unit": "ml"})
    await api.ada.post(
        "/api/pantry/restock", json={"name": "Aceite", "unit": "ml", "quantity": 500}
    )
    assert await pantry(api) == {("Aceite", "ml"): None}


async def test_ticking_or_unticking_a_line_never_changes_the_pantry(api: Api) -> None:
    await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200, "unit": "g"})
    week = MONDAY.isoformat()
    for checked in (True, False):
        await api.ada.put(
            f"/api/shopping/{week}/checks", json={"key": "arroz|g", "checked": checked}
        )
        assert await pantry(api) == {("Arroz", "g"): 200}


async def lentils_for_lunch(api: Api, servings: float = 2) -> dict:
    recipe = (
        await api.ada.post(
            "/api/recipes",
            json={
                "name": "Lentejas",
                "ingredients": [
                    {"name": "Lentejas", "quantity": 80, "unit": "g"},
                    {"name": "Zanahoria", "quantity": 1, "unit": "ud"},
                    {"name": "Leche", "quantity": 50, "unit": "ml"},
                    {"name": "Aceite", "quantity": 10, "unit": "ml"},
                    {"name": "Sal"},
                ],
            },
        )
    ).json()
    for item in (
        {"name": "Lentejas", "quantity": 100, "unit": "g"},
        {"name": "Leche", "quantity": 1, "unit": "l"},
        {"name": "Aceite", "unit": "ml"},
        {"name": "Sal", "quantity": 500, "unit": "g"},
    ):
        await api.ada.post("/api/pantry", json=item)
    meal = {"recipe_id": recipe["id"], "servings": servings, "prepared": True}
    return (await api.ada.put(f"/api/meals/{MONDAY}/lunch", json=meal)).json()


BEFORE = {
    ("Aceite", "ml"): None,
    ("Leche", "l"): 1,
    ("Lentejas", "g"): 100,
    ("Sal", "g"): 500,
}


async def test_marking_a_meal_prepared_never_changes_the_pantry_by_itself(api: Api) -> None:
    meal = await lentils_for_lunch(api)
    assert meal["prepared"]
    assert await pantry(api) == BEFORE
    unmarked = {"recipe_id": meal["recipe_id"], "servings": 2, "prepared": False}
    await api.ada.put(f"/api/meals/{MONDAY}/lunch", json=unmarked)
    assert await pantry(api) == BEFORE


async def test_the_offer_says_what_would_be_taken_without_taking_it(api: Api) -> None:
    meal = await lentils_for_lunch(api)
    offer = await api.ada.get(f"/api/pantry/use?meal_id={meal['id']}")
    assert offer.status_code == 200
    assert [(u["name"], u["status"], u["quantity"], u["left"]) for u in offer.json()["uses"]] == [
        ("Lentejas", "used", 160, 0),
        ("Aceite", "unmeasured", 20, None),
        ("Leche", "other_unit", 100, None),
        ("Sal", "to_taste", None, None),
        ("Zanahoria", "missing", 2, None),
    ]
    assert await pantry(api) == BEFORE


async def test_accepting_takes_only_what_is_there_in_the_same_unit(api: Api) -> None:
    meal = await lentils_for_lunch(api)
    used = await api.ada.post("/api/pantry/use", json={"meal_ids": [meal["id"]]})
    assert used.status_code == 200
    assert [u["name"] for u in used.json()["uses"] if u["status"] == "used"] == ["Lentejas"]
    # 160 g needed and 100 g at home: down to zero, never below.
    assert await pantry(api) == {**BEFORE, ("Lentejas", "g"): 0}


async def test_a_meal_without_a_recipe_takes_nothing(api: Api) -> None:
    meal = (await api.ada.put(f"/api/meals/{MONDAY}/dinner", json={"title": "Fuera"})).json()
    used = await api.ada.post("/api/pantry/use", json={"meal_ids": [meal["id"]]})
    assert used.json() == {"uses": []}


@pytest.mark.parametrize("method", ["get", "post"])
async def test_another_persons_meal_cannot_take_from_a_pantry(api: Api, method: str) -> None:
    meal = await lentils_for_lunch(api)
    if method == "get":
        answer = await api.bob.get(f"/api/pantry/use?meal_id={meal['id']}")
    else:
        answer = await api.bob.post("/api/pantry/use", json={"meal_ids": [meal["id"]]})
    assert answer.status_code == 404
    assert await pantry(api) == BEFORE


async def test_the_review_saves_what_is_there_and_when(api: Api) -> None:
    assert (await api.ada.get("/api/pantry/review")).json() == {"reviewed_at": None}
    rice = (
        await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200, "unit": "g"})
    ).json()
    oil = (await api.ada.post("/api/pantry", json={"name": "Aceite", "unit": "ml"})).json()
    salt = (
        await api.ada.post("/api/pantry", json={"name": "Sal", "quantity": 1, "unit": "kg"})
    ).json()

    review = {
        "items": [{"id": rice["id"], "quantity": 50}, {"id": salt["id"], "quantity": 1}],
        "removed": [oil["id"]],
    }
    saved = await api.ada.put("/api/pantry/review", json=review)
    assert saved.status_code == 200
    reviewed_at = saved.json()["reviewed_at"]
    assert reviewed_at is not None
    assert (await api.ada.get("/api/pantry/review")).json() == {"reviewed_at": reviewed_at}
    assert await pantry(api) == {("Arroz", "g"): 50, ("Sal", "kg"): 1}


async def test_a_review_with_someone_elses_item_changes_nothing(api: Api) -> None:
    rice = (
        await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200, "unit": "g"})
    ).json()
    own = (
        await api.bob.post("/api/pantry", json={"name": "Pan", "quantity": 1, "unit": "ud"})
    ).json()
    review = {"items": [{"id": own["id"], "quantity": 2}, {"id": rice["id"], "quantity": 0}]}
    assert (await api.bob.put("/api/pantry/review", json=review)).status_code == 404
    assert (
        await api.bob.put("/api/pantry/review", json={"removed": [rice["id"]]})
    ).status_code == 404
    assert await pantry(api) == {("Arroz", "g"): 200}
    assert (await api.bob.get("/api/pantry/review")).json() == {"reviewed_at": None}
    assert [item["quantity"] for item in (await api.bob.get("/api/pantry")).json()] == [1]


async def test_a_purchase_that_would_overflow_the_pantry_is_refused(api: Api) -> None:
    await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 999_500, "unit": "g"})
    too_much = {"name": "Arroz", "unit": "g", "quantity": 1000}
    assert (await api.ada.post("/api/pantry/restock", json=too_much)).status_code == 422
    assert await pantry(api) == {("Arroz", "g"): 999_500}


async def test_buying_and_cooking_use_the_same_item_when_two_share_a_name(api: Api) -> None:
    # The database tells "L" from "l"; the pantry's rules do not. The first one is used.
    await api.ada.post("/api/pantry", json={"name": "Leche", "quantity": 1, "unit": "L"})
    await api.ada.post("/api/pantry", json={"name": "Leche", "quantity": 5, "unit": "l"})
    await api.ada.post("/api/pantry/restock", json={"name": "leche", "unit": "l", "quantity": 1})
    recipe = (
        await api.ada.post(
            "/api/recipes",
            json={
                "name": "Batido",
                "ingredients": [{"name": "Leche", "quantity": 0.5, "unit": "l"}],
            },
        )
    ).json()
    meal = (
        await api.ada.put(f"/api/meals/{MONDAY}/snack", json={"recipe_id": recipe["id"]})
    ).json()
    await api.ada.post("/api/pantry/use", json={"meal_ids": [meal["id"]]})
    assert await pantry(api) == {("Leche", "L"): 1.5, ("Leche", "l"): 5}


async def test_a_review_item_without_its_quantity_is_refused(api: Api) -> None:
    rice = (
        await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 200, "unit": "g"})
    ).json()
    answer = await api.ada.put("/api/pantry/review", json={"items": [{"id": rice["id"]}]})
    assert answer.status_code == 422
    assert await pantry(api) == {("Arroz", "g"): 200}
