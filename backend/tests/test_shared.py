"""Shared expenses: a movement split in equal parts, of which only one's own share is spent."""

import datetime as dt

from .conftest import Api

MONTH = "2026-11"
DAY = "2026-11-10"


def expense(description: str, amount_cents: int, **extra: object) -> dict[str, object]:
    return {"day": DAY, "description": description, "amount_cents": amount_cents, **extra}


async def spent(api: Api, month: str = MONTH) -> int:
    summary = (await api.ada.get(f"/api/finance/summary?month={month}")).json()
    return summary["spending"]["spent_cents"]


async def test_the_module_is_off_until_turned_on_in_the_profile(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    assert profile["shared_expenses"] is False
    turned_on = await api.ada.put("/api/profile", json={**profile, "shared_expenses": True})
    assert turned_on.json()["shared_expenses"] is True
    assert (await api.ada.get("/api/profile")).json()["shared_expenses"] is True


async def test_a_shared_expense_keeps_its_total_and_counts_only_ones_share(api: Api) -> None:
    rent = (await api.ada.get("/api/categories")).json()[0]
    await api.ada.put(
        f"/api/categories/{rent['id']}",
        json={"name": rent["name"], "monthly_budget_cents": 50_000},
    )
    created = await api.ada.post(
        "/api/transactions",
        json=expense("Alquiler", 90_000, category_id=rent["id"], split_count=3),
    )
    assert created.status_code == 201
    body = created.json()
    assert (body["amount_cents"], body["split_count"], body["own_cents"]) == (90_000, 3, 30_000)
    assert (body["paid_by_me"], body["settled"]) == (True, False)
    (listed,) = (await api.ada.get(f"/api/transactions?month={MONTH}")).json()
    assert listed == body

    summary = (await api.ada.get(f"/api/finance/summary?month={MONTH}")).json()["spending"]
    assert summary["spent_cents"] == 30_000
    (row,) = [c for c in summary["by_category"] if c["category_id"] == rent["id"]]
    assert (row["spent_cents"], row["budget_cents"]) == (30_000, 50_000)
    (november,) = [
        m
        for m in (await api.ada.get("/api/finance/year?year=2026")).json()["months"]
        if m["month"] == MONTH
    ]
    assert november["spent_cents"] == 30_000


async def test_home_counts_only_ones_share_too(api: Api) -> None:
    day = (await api.ada.get("/api/today")).json()["date"]
    await api.ada.post(
        "/api/transactions",
        json={"day": day, "description": "Luz", "amount_cents": 6_000, "split_count": 2},
    )
    assert (await api.ada.get("/api/today")).json()["spending"]["spent_cents"] == 3_000


async def test_a_share_is_rounded_to_the_cent(api: Api) -> None:
    created = await api.ada.post("/api/transactions", json=expense("Wifi", 1_000, split_count=3))
    assert created.json()["own_cents"] == 333
    shared = (await api.ada.get(f"/api/finance/shared?month={MONTH}")).json()
    assert (shared["own_cents"], shared["to_collect_cents"]) == (333, 667)


async def test_the_months_shared_summary_says_what_is_pending(api: Api) -> None:
    await api.ada.post("/api/transactions", json=expense("Alquiler", 90_000, split_count=3))
    await api.ada.post(
        "/api/transactions", json=expense("Gas", 6_000, split_count=2, paid_by_me=False)
    )
    await api.ada.post(
        "/api/transactions", json=expense("Limpieza", 4_000, split_count=2, settled=True)
    )
    await api.ada.post("/api/transactions", json=expense("Café", 300))
    await api.ada.post(
        "/api/transactions",
        json={**expense("Del mes siguiente", 2_000, split_count=2), "day": "2026-12-01"},
    )

    shared = (await api.ada.get(f"/api/finance/shared?month={MONTH}")).json()
    assert [t["description"] for t in shared["transactions"]] == ["Alquiler", "Gas", "Limpieza"]
    assert shared["month"] == MONTH
    assert shared["total_cents"] == 100_000
    assert shared["own_cents"] == 30_000 + 3_000 + 2_000
    # What I paid for the others, still owed to me; what someone else paid for me, owed by me.
    assert (shared["to_collect_cents"], shared["to_pay_cents"]) == (60_000, 3_000)
    assert await spent(api) == 35_300


async def test_marking_a_shared_expense_settled_clears_what_is_pending(api: Api) -> None:
    created = (
        await api.ada.post("/api/transactions", json=expense("Alquiler", 90_000, split_count=3))
    ).json()
    path = f"/api/transactions/{created['id']}"
    movement = {k: v for k, v in created.items() if k not in ("id", "own_cents")}

    settled = await api.ada.put(path, json={**movement, "settled": True})
    assert settled.status_code == 200
    assert settled.json()["settled"] is True
    shared = (await api.ada.get(f"/api/finance/shared?month={MONTH}")).json()
    assert (shared["to_collect_cents"], shared["to_pay_cents"]) == (0, 0)
    assert shared["own_cents"] == 30_000  # Settling changes nothing of what was spent.
    assert await spent(api) == 30_000

    await api.ada.put(path, json={**movement, "settled": False})
    shared = (await api.ada.get(f"/api/finance/shared?month={MONTH}")).json()
    assert shared["to_collect_cents"] == 60_000


async def test_unsharing_a_movement_counts_it_whole_again(api: Api) -> None:
    created = (
        await api.ada.post(
            "/api/transactions",
            json=expense("Alquiler", 90_000, split_count=3, paid_by_me=False, settled=True),
        )
    ).json()
    assert await spent(api) == 30_000

    unshared = await api.ada.put(
        f"/api/transactions/{created['id']}", json=expense("Alquiler", 90_000, split_count=None)
    )
    body = unshared.json()
    assert (body["split_count"], body["own_cents"]) == (None, 90_000)
    # Not shared, there is nobody to pay or to settle with.
    assert (body["paid_by_me"], body["settled"]) == (True, False)
    assert await spent(api) == 90_000
    shared = (await api.ada.get(f"/api/finance/shared?month={MONTH}")).json()
    assert shared == {
        "month": MONTH,
        "total_cents": 0,
        "own_cents": 0,
        "to_collect_cents": 0,
        "to_pay_cents": 0,
        "transactions": [],
    }


async def test_only_an_expense_can_be_shared_between_two_to_twenty(api: Api) -> None:
    income = {**expense("Nómina", 100_000, split_count=2), "kind": "income"}
    assert (await api.ada.post("/api/transactions", json=income)).status_code == 422
    for count in (1, 21):
        movement = expense("Alquiler", 90_000, split_count=count)
        assert (await api.ada.post("/api/transactions", json=movement)).status_code == 422
    assert (await api.ada.get(f"/api/transactions?month={MONTH}")).json() == []


async def test_the_shared_summary_defaults_to_this_month(api: Api) -> None:
    day = (await api.ada.get("/api/today")).json()["date"]
    shared = (await api.ada.get("/api/finance/shared")).json()
    assert shared["month"] == f"{dt.date.fromisoformat(day):%Y-%m}"


async def test_shared_expenses_and_the_module_travel_in_the_backup(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "shared_expenses": True})
    await api.ada.post(
        "/api/transactions",
        json=expense("Gas", 6_000, split_count=2, paid_by_me=False, settled=True),
    )
    exported = (await api.ada.get("/api/export")).json()
    assert exported["profile"]["shared_expenses"] is True

    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    assert (await api.bob.get("/api/profile")).json()["shared_expenses"] is True
    (copied,) = (await api.bob.get(f"/api/transactions?month={MONTH}")).json()
    assert (copied["split_count"], copied["paid_by_me"], copied["settled"]) == (2, False, True)
    assert copied["own_cents"] == 3_000
