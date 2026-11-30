"""The financial plan: fixed expenses and subscriptions, planned in the months they fall in."""

from typing import Any

from .conftest import Api

GYM = {
    "name": "Gimnasio",
    "amount_cents": 3_500,
    "category_id": None,
    "frequency": "monthly",
    "start_month": "2026-09",
    "end_month": None,
}


async def planned(api: Api, month: str) -> dict[str, Any]:
    response = await api.ada.get(f"/api/finance/summary?month={month}")
    assert response.status_code == 200
    return response.json()["spending"]


async def test_a_fixed_expense_can_be_created_changed_and_deleted(api: Api) -> None:
    category = (await api.ada.get("/api/categories")).json()[0]
    created = await api.ada.post("/api/fixed-expenses", json={**GYM, "name": "  Gimnasio "})
    assert created.status_code == 201
    expense = created.json()
    assert expense == {**GYM, "id": expense["id"]}
    assert (await api.ada.get("/api/fixed-expenses")).json() == [expense]

    changed = {
        **GYM,
        "name": "Seguro del coche",
        "amount_cents": 38_000,
        "category_id": category["id"],
        "frequency": "yearly",
        "start_month": "2026-03",
        "end_month": "2028-03",
    }
    path = f"/api/fixed-expenses/{expense['id']}"
    updated = await api.ada.put(path, json=changed)
    assert updated.status_code == 200
    assert updated.json() == {**changed, "id": expense["id"]}
    assert (await api.ada.get("/api/fixed-expenses")).json() == [updated.json()]

    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.get("/api/fixed-expenses")).json() == []
    assert (await api.ada.delete(path)).status_code == 404
    assert (await api.ada.put(path, json=GYM)).status_code == 404


async def test_a_fixed_expense_needs_valid_months_and_amount(api: Api) -> None:
    for wrong in (
        {"end_month": "2026-08"},  # before the start
        {"start_month": "2026-13"},
        {"start_month": "2026-09-01"},
        {"end_month": "2026"},
        {"frequency": "weekly"},
        {"amount_cents": 0},
        {"name": "   "},
        {"start_month": "0000-01"},
        {"end_month": "0000-12"},
    ):
        response = await api.ada.post("/api/fixed-expenses", json={**GYM, **wrong})
        assert response.status_code == 422, wrong
    # The last month a date can hold is a valid end.
    far = {**GYM, "end_month": "9999-12"}
    assert (await api.ada.post("/api/fixed-expenses", json=far)).status_code == 201
    # The same month as start and end is one month.
    same = {**GYM, "end_month": GYM["start_month"]}
    assert (await api.ada.post("/api/fixed-expenses", json=same)).status_code == 201


async def test_a_fixed_expense_cannot_use_a_missing_category(api: Api) -> None:
    response = await api.ada.post("/api/fixed-expenses", json={**GYM, "category_id": 999_999})
    assert response.status_code == 404


async def test_it_is_planned_in_the_months_it_falls_in_and_in_no_other(api: Api) -> None:
    await api.ada.post("/api/fixed-expenses", json={**GYM, "end_month": "2026-11"})
    insurance = {
        **GYM,
        "name": "Seguro del coche",
        "amount_cents": 38_000,
        "frequency": "yearly",
        "start_month": "2026-10",
    }
    insurance_id = (await api.ada.post("/api/fixed-expenses", json=insurance)).json()["id"]

    def names(spending: dict[str, Any]) -> list[str]:
        return [item["name"] for item in spending["planned"]]

    assert names(await planned(api, "2026-08")) == []
    assert names(await planned(api, "2026-09")) == ["Gimnasio"]
    october = await planned(api, "2026-10")
    assert names(october) == ["Gimnasio", "Seguro del coche"]
    assert october["planned_cents"] == 3_500 + 38_000
    assert october["planned"][1] == {
        "fixed_expense_id": insurance_id,
        "name": "Seguro del coche",
        "amount_cents": 38_000,
        "category_id": None,
        "frequency": "yearly",
    }
    assert names(await planned(api, "2026-11")) == ["Gimnasio"]
    # After its last month the gym is gone; the insurance only comes back next October.
    assert names(await planned(api, "2026-12")) == []
    assert (await planned(api, "2026-12"))["planned_cents"] == 0
    assert names(await planned(api, "2027-09")) == []
    assert names(await planned(api, "2027-10")) == ["Seguro del coche"]


async def test_a_planned_amount_is_not_spent_until_there_is_a_movement(api: Api) -> None:
    category = (await api.ada.get("/api/categories")).json()[0]
    await api.ada.post("/api/fixed-expenses", json={**GYM, "category_id": category["id"]})

    october = await planned(api, "2026-10")
    assert october["planned_cents"] == 3_500
    assert october["spent_cents"] == 0
    row = next(row for row in october["by_category"] if row["category_id"] == category["id"])
    assert row["spent_cents"] == 0

    movement = {
        "day": "2026-10-02",
        "description": "Gimnasio",
        "amount_cents": 3_500,
        "category_id": category["id"],
    }
    assert (await api.ada.post("/api/transactions", json=movement)).status_code == 201
    october = await planned(api, "2026-10")
    # The movement is what counts as spent, once; the plan stays what it was.
    assert (october["spent_cents"], october["planned_cents"]) == (3_500, 3_500)


async def test_deleting_its_category_keeps_the_fixed_expense(api: Api) -> None:
    category = (await api.ada.post("/api/categories", json={"name": "Deporte"})).json()
    await api.ada.post("/api/fixed-expenses", json={**GYM, "category_id": category["id"]})
    assert (await api.ada.delete(f"/api/categories/{category['id']}")).status_code == 204

    (expense,) = (await api.ada.get("/api/fixed-expenses")).json()
    assert (expense["name"], expense["category_id"]) == ("Gimnasio", None)
