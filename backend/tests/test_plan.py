"""The financial plan: fixed expenses and subscriptions, planned in the months they fall in."""

import shutil
from pathlib import Path
from typing import Any

import asyncpg
import pytest

from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate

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


# Planned income ------------------------------------------------------------------------------

SALARY = {
    "name": "Nómina",
    "amount_cents": 235_000,
    "frequency": "monthly",
    "start_month": "2026-01",
    "end_month": None,
}


async def test_planned_income_can_be_created_changed_and_deleted(api: Api) -> None:
    created = await api.ada.post("/api/planned-incomes", json={**SALARY, "name": " Nómina "})
    assert created.status_code == 201
    income = created.json()
    assert income == {**SALARY, "id": income["id"]}
    assert (await api.ada.get("/api/planned-incomes")).json() == [income]

    bonus = {**SALARY, "name": "Paga extra", "frequency": "yearly", "start_month": "2026-06"}
    path = f"/api/planned-incomes/{income['id']}"
    updated = await api.ada.put(path, json=bonus)
    assert updated.status_code == 200
    assert updated.json() == {**bonus, "id": income["id"]}

    for wrong in ({"end_month": "2026-05"}, {"amount_cents": 0}, {"start_month": "0000-01"}):
        assert (await api.ada.put(path, json={**bonus, **wrong})).status_code == 422, wrong
        assert (
            await api.ada.post("/api/planned-incomes", json={**bonus, **wrong})
        ).status_code == 422
    assert (await api.ada.get("/api/planned-incomes")).json() == [updated.json()]

    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.get("/api/planned-incomes")).json() == []
    assert (await api.ada.delete(path)).status_code == 404
    assert (await api.ada.put(path, json=SALARY)).status_code == 404


async def test_planned_income_is_kept_apart_from_income_collected(api: Api) -> None:
    salary_id = (await api.ada.post("/api/planned-incomes", json=SALARY)).json()["id"]
    bonus = {**SALARY, "name": "Paga extra", "amount_cents": 120_000, "frequency": "yearly"}
    await api.ada.post("/api/planned-incomes", json={**bonus, "start_month": "2026-06"})

    june = await planned(api, "2026-06")
    # Planned is not collected: no movement, no income.
    assert (june["income_cents"], june["planned_income_cents"]) == (0, 235_000 + 120_000)
    assert june["planned_income"] == [
        {
            "planned_income_id": salary_id,
            "name": "Nómina",
            "amount_cents": 235_000,
            "frequency": "monthly",
        },
        {
            "planned_income_id": june["planned_income"][1]["planned_income_id"],
            "name": "Paga extra",
            "amount_cents": 120_000,
            "frequency": "yearly",
        },
    ]
    assert (await planned(api, "2026-07"))["planned_income_cents"] == 235_000

    movement = {
        "day": "2026-06-30",
        "description": "Nómina",
        "amount_cents": 234_000,
        "kind": "income",
    }
    assert (await api.ada.post("/api/transactions", json=movement)).status_code == 201
    june = await planned(api, "2026-06")
    # The movement is what was collected; the plan stays what it was.
    assert (june["income_cents"], june["planned_income_cents"]) == (234_000, 355_000)


async def test_without_planned_income_the_months_budget_is_unknown_not_zero(api: Api) -> None:
    await api.ada.post("/api/fixed-expenses", json={**GYM, "start_month": "2026-01"})
    await api.ada.post(
        "/api/transactions",
        json={
            "day": "2026-03-01",
            "description": "Nómina",
            "amount_cents": 200_000,
            "kind": "income",
        },
    )

    march = await planned(api, "2026-03")
    # Income collected is not a plan: with nothing planned, the budget is unknown.
    assert (march["planned_income"], march["planned_income_cents"]) == ([], None)
    assert march["available_cents"] is None
    assert march["planned_cents"] == 3_500

    await api.ada.post("/api/planned-incomes", json={**SALARY, "start_month": "2026-04"})
    assert (await planned(api, "2026-03"))["available_cents"] is None
    april = await planned(api, "2026-04")
    assert april["planned_income_cents"] == 235_000
    # What the planned income leaves once the fixed expenses are paid.
    assert april["available_cents"] == 235_000 - 3_500


# The year, planned against real ---------------------------------------------------------------


async def test_the_year_has_twelve_months_whose_figures_match_each_month(api: Api) -> None:
    category = (await api.ada.get("/api/categories")).json()[0]
    gym = {**GYM, "category_id": category["id"], "start_month": "2026-03", "end_month": "2026-10"}
    await api.ada.post("/api/fixed-expenses", json=gym)
    insurance = {**GYM, "name": "Seguro", "amount_cents": 38_000, "frequency": "yearly"}
    await api.ada.post("/api/fixed-expenses", json={**insurance, "start_month": "2025-06"})
    await api.ada.post("/api/planned-incomes", json={**SALARY, "start_month": "2026-02"})
    bonus = {**SALARY, "name": "Paga extra", "amount_cents": 120_000, "frequency": "yearly"}
    await api.ada.post("/api/planned-incomes", json={**bonus, "start_month": "2026-12"})
    for day, kind, cents in (
        ("2026-03-02", "expense", 3_500),
        ("2026-03-15", "expense", 6_000),
        ("2026-03-20", "refund", 1_000),
        ("2026-03-31", "income", 234_000),
        ("2026-06-10", "income", 50_000),
        ("2026-07-01", "investment", 30_000),
        ("2025-12-31", "expense", 9_999),  # another year
        ("2027-01-01", "expense", 9_999),
    ):
        movement = {"day": day, "description": "Movimiento", "amount_cents": cents, "kind": kind}
        assert (await api.ada.post("/api/transactions", json=movement)).status_code == 201

    response = await api.ada.get("/api/finance/year?year=2026")
    assert response.status_code == 200
    year = response.json()
    assert year["year"] == 2026
    assert [m["month"] for m in year["months"]] == [f"2026-{n:02}" for n in range(1, 13)]
    with_movements = {"2026-03", "2026-06", "2026-07"}
    for row in year["months"]:
        month = await planned(api, row["month"])
        # The same figures as the month's own summary; empty where it has nothing to say.
        real = row["month"] in with_movements
        assert row["spent_cents"] == (month["spent_cents"] if real else None), row
        assert row["income_cents"] == (month["income_cents"] if real else None), row
        assert row["planned_cents"] == (month["planned_cents"] or None), row
        assert row["planned_income_cents"] == month["planned_income_cents"], row

    by_month = {row["month"]: row for row in year["months"]}
    assert by_month["2026-03"] == {
        "month": "2026-03",
        "spent_cents": 3_500 + 6_000 - 1_000,
        "income_cents": 234_000,
        "planned_cents": 3_500,
        "planned_income_cents": 235_000,
    }
    assert by_month["2026-06"]["planned_cents"] == 3_500 + 38_000
    # Money that only changes place is a movement, but nothing spent or collected.
    assert (by_month["2026-07"]["spent_cents"], by_month["2026-07"]["income_cents"]) == (0, 0)
    assert by_month["2026-12"]["planned_income_cents"] == 235_000 + 120_000
    assert year["totals"] == {
        "spent_cents": 8_500,
        "income_cents": 284_000,
        "planned_cents": 8 * 3_500 + 38_000,
        "planned_income_cents": 11 * 235_000 + 120_000,
    }


async def test_a_month_without_data_is_empty_not_zero(api: Api) -> None:
    year = (await api.ada.get("/api/finance/year?year=2026")).json()
    empty = {
        "spent_cents": None,
        "income_cents": None,
        "planned_cents": None,
        "planned_income_cents": None,
    }
    assert [{k: v for k, v in m.items() if k != "month"} for m in year["months"]] == [empty] * 12
    assert year["totals"] == empty

    await api.ada.post("/api/fixed-expenses", json={**GYM, "start_month": "2026-11"})
    november = (await api.ada.get("/api/finance/year?year=2026")).json()["months"][10]
    # Planned, nothing recorded: what was spent is still unknown, not zero.
    assert november == {**empty, "month": "2026-11", "planned_cents": 3_500}


async def test_the_year_defaults_to_this_one_and_refuses_a_wrong_year(api: Api) -> None:
    this_year = (await api.ada.get("/api/finance/year")).json()["year"]
    today = (await api.ada.get("/api/today")).json()["date"]
    assert this_year == int(today[:4])
    for wrong in ("0", "10000", "dos mil"):
        assert (await api.ada.get(f"/api/finance/year?year={wrong}")).status_code == 422


# Income categories and the year by category ----------------------------------------------------


async def kinds(api: Api) -> tuple[dict[str, int], dict[str, int]]:
    spending = {c["name"]: c["id"] for c in (await api.ada.get("/api/categories")).json()}
    income = {c["name"]: c["id"] for c in (await api.ada.get("/api/categories?kind=income")).json()}
    return spending, income


async def test_categories_are_of_spending_or_of_income_and_stay_so(api: Api) -> None:
    spending, income = await kinds(api)
    # A new account starts with both, and the plain list is still the spending one.
    assert list(income) == ["Nómina", "Intereses", "Otros ingresos"]
    assert "Alimentación" in spending
    assert not set(spending) & set(income)

    created = await api.ada.post(
        "/api/categories", json={"name": "Alquiler cobrado", "kind": "income"}
    )
    assert (created.status_code, created.json()["kind"]) == (201, "income")
    # Changing it does not move it to the other kind.
    changed = await api.ada.put(
        f"/api/categories/{created.json()['id']}", json={"name": "Alquileres", "kind": "expense"}
    )
    assert (changed.status_code, changed.json()["kind"]) == (200, "income")
    assert "Alquileres" in (await kinds(api))[1]
    assert (await api.ada.get("/api/categories?kind=otra")).status_code == 422


async def test_an_income_takes_an_income_category_and_only_an_income_does(api: Api) -> None:
    spending, income = await kinds(api)
    salary = {"day": "2026-11-01", "description": "Nómina", "amount_cents": 200_000}
    filed = await api.ada.post(
        "/api/transactions", json={**salary, "kind": "income", "category_id": income["Nómina"]}
    )
    assert (filed.status_code, filed.json()["category_id"]) == (201, income["Nómina"])
    for wrong in (
        {**salary, "kind": "income", "category_id": spending["Alimentación"]},
        {**salary, "kind": "expense", "category_id": income["Nómina"]},
        {**salary, "kind": "transfer", "category_id": income["Nómina"]},
    ):
        assert (await api.ada.post("/api/transactions", json=wrong)).status_code == 422
        changed = await api.ada.put(f"/api/transactions/{filed.json()['id']}", json=wrong)
        assert changed.status_code == 422
    rows = {"rows": [{**salary, "kind": "expense", "category_id": income["Nómina"]}]}
    assert (await api.ada.post("/api/transactions/import", json=rows)).status_code == 422
    # A fixed expense is spending: it cannot be filed under an income category.
    fixed = {**GYM, "category_id": income["Nómina"]}
    assert (await api.ada.post("/api/fixed-expenses", json=fixed)).status_code == 404
    # An income category is not a line of the month's spending.
    summary = (await api.ada.get("/api/finance/summary?month=2026-11")).json()["spending"]
    assert income["Nómina"] not in [c["category_id"] for c in summary["by_category"]]
    assert summary["income_cents"] == 200_000


async def test_the_year_says_where_the_money_went_and_where_it_came_from(api: Api) -> None:
    spending, income = await kinds(api)
    movements = [
        ("2026-01-05", "Nómina", 200_000, "income", income["Nómina"]),
        ("2026-02-05", "Nómina", 210_000, "income", income["Nómina"]),
        ("2026-02-10", "Intereses", 1_500, "income", income["Intereses"]),
        ("2026-03-01", "Bizum", 2_000, "income", None),
        ("2026-01-10", "Súper", 30_000, "expense", spending["Alimentación"]),
        ("2026-02-11", "Súper", 5_000, "refund", spending["Alimentación"]),
        ("2026-02-12", "Tren", 4_000, "expense", spending["Transporte"]),
        ("2026-02-13", "Devuelto", 900, "refund", spending["Ocio"]),
        ("2026-03-02", "Varios", 700, "expense", None),
        ("2026-03-03", "Al fondo", 50_000, "investment", None),
        ("2025-12-31", "Otro año", 99_999, "expense", spending["Ocio"]),
    ]
    for day, description, cents, kind, category in movements:
        body = {
            "day": day,
            "description": description,
            "amount_cents": cents,
            "kind": kind,
            "category_id": category,
        }
        assert (await api.ada.post("/api/transactions", json=body)).status_code == 201

    year = (await api.ada.get("/api/finance/year?year=2026")).json()

    assert [(c["name"], c["cents"]) for c in year["spending"]] == [
        ("Alimentación", 25_000),
        ("Transporte", 4_000),
        ("Sin categoría", 700),
    ]
    assert [(c["name"], c["cents"]) for c in year["income"]] == [
        ("Nómina", 410_000),
        ("Sin categoría", 2_000),
        ("Intereses", 1_500),
    ]
    assert year["income"][0]["category_id"] == income["Nómina"]
    assert sum(c["cents"] for c in year["income"]) == year["totals"]["income_cents"]
    # Nothing of another year, and an empty year names no category.
    empty = (await api.ada.get("/api/finance/year?year=2024")).json()
    assert (empty["spending"], empty["income"]) == ([], [])
    # Bob sees none of it.
    other = (await api.bob.get("/api/finance/year?year=2026")).json()
    assert (other["spending"], other["income"]) == ([], [])


async def test_a_file_proposes_income_categories_for_income_only(api: Api) -> None:
    _, income = await kinds(api)
    earlier = {
        "day": "2026-10-01",
        "description": "Nómina Ejemplo",
        "amount_cents": 1,
        "kind": "income",
        "category_id": income["Nómina"],
    }
    assert (await api.ada.post("/api/transactions", json=earlier)).status_code == 201
    csv = "Fecha;Concepto;Importe\n05/11/2026;Nómina Ejemplo;1.500,00\n06/11/2026;Nómina Ejemplo;-3,00\n"
    rows = (await api.ada.post("/api/transactions/import/preview", json={"text": csv})).json()[
        "rows"
    ]
    # The income gets its income category; the expense with the same words gets none of them.
    assert [(r["kind"], r["category_id"]) for r in rows] == [
        ("income", income["Nómina"]),
        ("expense", None),
    ]
    assert (await api.ada.post("/api/transactions/import", json={"rows": rows})).status_code == 201


async def test_a_copy_merged_into_an_account_never_mixes_the_kinds(api: Api) -> None:
    # The account has "Intereses" as an income category; the copy has it as a spending one.
    copy = {
        "categories": [{"id": 5, "name": "Intereses"}, {"id": 6, "name": "Nueva de gasto"}],
        "transactions": [
            {"day": "2026-11-02", "description": "Comisión", "amount_cents": 300, "category_id": 5},
            {"day": "2026-11-03", "description": "Otra", "amount_cents": 200, "category_id": 6},
        ],
        "fixed_expenses": [{**GYM, "category_id": 5}],
    }
    assert (await api.ada.post("/api/import", json=copy)).status_code == 200

    spending, income = await kinds(api)
    assert "Intereses" in income
    assert "Intereses" not in spending
    saved = {
        t["description"]: t["category_id"]
        for t in (await api.ada.get("/api/transactions?month=2026-11")).json()
    }
    assert saved == {"Comisión": None, "Otra": spending["Nueva de gasto"]}
    assert [f["category_id"] for f in (await api.ada.get("/api/fixed-expenses")).json()] == [None]
    # So the month still adds up: what lost its category is "Sin categoría".
    month = (await api.ada.get("/api/finance/summary?month=2026-11")).json()["spending"]
    assert sum(c["spent_cents"] for c in month["by_category"]) == month["spent_cents"] == 500


async def test_the_migration_gives_existing_accounts_income_categories_and_changes_no_other(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    later = "0029_income_categories"
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem != later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    ada = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    bob = await users.create_user(db_conn, "bob@example.com", "correct horse battery staple")
    # Ada uses the app (a profile, categories, one named like a default); Bob never opened it.
    await db_conn.execute("INSERT INTO profiles (user_id) VALUES ($1)", ada.id)
    await db_conn.execute(
        "INSERT INTO categories (user_id, name, monthly_budget_cents, position)"
        " VALUES ($1, 'Alimentación', 30000, 0), ($1, 'nómina', NULL, 1)",
        ada.id,
    )

    shutil.copy(MIGRATIONS_DIR / f"{later}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == [later]

    rows = await db_conn.fetch(
        "SELECT user_id, name, kind, monthly_budget_cents FROM categories ORDER BY kind, position, id"
    )
    assert [tuple(row) for row in rows] == [
        (ada.id, "Alimentación", "expense", 30000),
        # The one that was there keeps its name and its kind: the default with that name is not added.
        (ada.id, "nómina", "expense", None),
        (ada.id, "Intereses", "income", None),
        (ada.id, "Otros ingresos", "income", None),
    ]
    assert bob.id not in {row["user_id"] for row in rows}
    with pytest.raises(asyncpg.CheckViolationError):
        await db_conn.execute("UPDATE categories SET kind = 'otra'")
