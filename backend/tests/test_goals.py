"""Savings goals: an amount by a date, and how much is left."""

import datetime as dt

from .conftest import Api


async def today(api: Api) -> dt.date:
    return dt.date.fromisoformat((await api.ada.get("/api/today")).json()["date"])


def months_ahead(day: dt.date, months: int) -> dt.date:
    """The last day of the month `months` after `day`'s."""
    number = day.year * 12 + day.month - 1 + months + 1
    return dt.date(number // 12, number % 12 + 1, 1) - dt.timedelta(days=1)


async def test_a_goal_says_how_much_is_left_and_what_to_save_each_month(api: Api) -> None:
    due = months_ahead(await today(api), 6)  # this month and six more: 7 months
    goal = {
        "name": " Viaje ",
        "target_cents": 500_000,
        "target_day": f"{due}",
        "saved_cents": 80_000,
    }
    created = await api.ada.post("/api/savings-goals", json=goal)
    assert created.status_code == 201
    body = created.json()
    assert body == {
        "id": body["id"],
        "name": "Viaje",
        "target_cents": 500_000,
        "target_day": f"{due}",
        "account_id": None,
        "saved_cents": 80_000,
        "current_cents": 80_000,
        "remaining_cents": 420_000,
        "months_left": 7,
        "monthly_cents": 60_000,
    }
    assert (await api.ada.get("/api/savings-goals")).json() == [body]

    path = f"/api/savings-goals/{body['id']}"
    updated = await api.ada.put(path, json={**goal, "saved_cents": 500_000})
    assert updated.status_code == 200
    # Reached: nothing left, nothing more to save.
    assert (updated.json()["remaining_cents"], updated.json()["monthly_cents"]) == (0, None)
    more = await api.ada.put(path, json={**goal, "saved_cents": 600_000})
    assert more.json()["remaining_cents"] == 0

    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.get("/api/savings-goals")).json() == []
    assert (await api.ada.delete(path)).status_code == 404
    assert (await api.ada.put(path, json=goal)).status_code == 404


async def test_a_goal_whose_date_has_passed_still_says_what_is_left(api: Api) -> None:
    past = (await today(api)) - dt.timedelta(days=1)
    goal = {
        "name": "Coche",
        "target_cents": 300_000,
        "target_day": f"{past}",
        "saved_cents": 100_000,
    }
    body = (await api.ada.post("/api/savings-goals", json=goal)).json()
    assert body["remaining_cents"] == 200_000
    assert (body["months_left"], body["monthly_cents"]) == (None, None)


async def test_a_goal_tied_to_an_account_counts_what_the_account_is_worth(api: Api) -> None:
    account = (await api.ada.post("/api/accounts", json={"name": "Colchón"})).json()
    due = months_ahead(await today(api), 0)
    goal = {
        "name": "Fondo de emergencia",
        "target_cents": 600_000,
        "target_day": f"{due}",
        "account_id": account["id"],
        "saved_cents": 1,  # ignored while it has an account
    }
    body = (await api.ada.post("/api/savings-goals", json=goal)).json()
    # No valuation yet: nothing saved.
    assert (body["current_cents"], body["remaining_cents"]) == (0, 600_000)
    assert body["monthly_cents"] == 600_000

    await api.ada.put(
        f"/api/accounts/{account['id']}/values/2026-01-01", json={"value_cents": 100_000}
    )
    await api.ada.put(
        f"/api/accounts/{account['id']}/values/2026-02-01", json={"value_cents": 250_000}
    )
    (body,) = (await api.ada.get("/api/savings-goals")).json()
    assert (body["current_cents"], body["remaining_cents"]) == (250_000, 350_000)

    # Without its account the goal stays, with what was noted by hand.
    assert (await api.ada.delete(f"/api/accounts/{account['id']}")).status_code == 204
    (body,) = (await api.ada.get("/api/savings-goals")).json()
    assert (body["account_id"], body["current_cents"]) == (None, 1)


async def test_a_goal_needs_an_amount_a_date_and_an_account_of_yours(api: Api) -> None:
    goal = {"name": "Viaje", "target_cents": 100, "target_day": "2027-01-01"}
    for wrong in (
        {"target_cents": 0},
        {"saved_cents": -1},
        {"target_day": "enero"},
        {"target_day": None},
        {"name": "  "},
    ):
        response = await api.ada.post("/api/savings-goals", json={**goal, **wrong})
        assert response.status_code == 422, wrong
    missing = await api.ada.post("/api/savings-goals", json={**goal, "account_id": 999_999})
    assert missing.status_code == 404


async def test_a_debt_never_counts_as_savings(api: Api) -> None:
    loan = (await api.ada.post("/api/accounts", json={"name": "Préstamo", "kind": "debt"})).json()
    goal = {"name": "Reserva", "target_cents": 100_000, "target_day": "2030-01-01"}
    tied = await api.ada.post("/api/savings-goals", json={**goal, "account_id": loan["id"]})
    assert tied.status_code == 422

    # An account that becomes a debt after the goal was tied to it stops counting.
    account = (await api.ada.post("/api/accounts", json={"name": "Colchón"})).json()
    await api.ada.put(
        f"/api/accounts/{account['id']}/values/2026-01-01", json={"value_cents": 40_000}
    )
    body = (
        await api.ada.post("/api/savings-goals", json={**goal, "account_id": account["id"]})
    ).json()
    assert body["current_cents"] == 40_000
    await api.ada.put(f"/api/accounts/{account['id']}", json={"name": "Colchón", "kind": "debt"})
    (body,) = (await api.ada.get("/api/savings-goals")).json()
    assert (body["current_cents"], body["remaining_cents"]) == (0, 100_000)
