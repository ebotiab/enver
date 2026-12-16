"""The app's areas against a real PostgreSQL: agenda, training, meals, finance and the home screen."""

import datetime as dt

from .conftest import Api

MONDAY = dt.date(2026, 11, 30)


def day(offset: int = 0) -> str:
    return (MONDAY + dt.timedelta(days=offset)).isoformat()


# Agenda --------------------------------------------------------------------------------------


async def test_a_task_keeps_its_first_completion_time(api: Api) -> None:
    created = await api.ada.post("/api/tasks", json={"title": " Llamar al banco ", "due_on": day()})
    assert created.status_code == 201
    task = created.json()
    assert (task["title"], task["done"], task["done_at"]) == ("Llamar al banco", False, None)

    done = (await api.ada.put(f"/api/tasks/{task['id']}", json={**task, "done": True})).json()
    again = (await api.ada.put(f"/api/tasks/{task['id']}", json={**done, "notes": "Hecho"})).json()
    assert done["done"]
    assert again["done_at"] == done["done_at"]

    assert (await api.ada.get("/api/tasks")).json() == []
    assert [t["id"] for t in (await api.ada.get("/api/tasks?state=done")).json()] == [task["id"]]
    reopened = (await api.ada.put(f"/api/tasks/{task['id']}", json={**again, "done": False})).json()
    assert reopened["done_at"] is None


async def test_open_tasks_come_by_due_date_with_undated_last(api: Api) -> None:
    for title, due_on in (("Sin fecha", None), ("Tarde", day(5)), ("Pronto", day(1))):
        await api.ada.post("/api/tasks", json={"title": title, "due_on": due_on})
    titles = [task["title"] for task in (await api.ada.get("/api/tasks")).json()]
    assert titles == ["Pronto", "Tarde", "Sin fecha"]


async def test_events_are_listed_when_any_of_their_days_is_in_the_range(api: Api) -> None:
    trip = {"title": "Sierra", "starts_on": day(4), "ends_on": day(6)}
    lunch = {"title": "Comida", "starts_on": day(5), "start_time": "14:00", "end_time": "15:00"}
    for event in (trip, lunch):
        assert (await api.ada.post("/api/events", json=event)).status_code == 201
    listed = (await api.ada.get(f"/api/events?start={day(5)}&end={day(5)}")).json()
    assert [event["title"] for event in listed] == ["Sierra", "Comida"]
    assert (await api.ada.get(f"/api/events?start={day(7)}&end={day(9)}")).json() == []


async def test_an_event_cannot_end_before_it_starts(api: Api) -> None:
    backwards = {"title": "Viaje", "starts_on": day(3), "ends_on": day(1)}
    assert (await api.ada.post("/api/events", json=backwards)).status_code == 422
    no_start = {"title": "Cita", "starts_on": day(), "end_time": "10:00"}
    assert (await api.ada.post("/api/events", json=no_start)).status_code == 422


async def test_a_habit_is_ticked_per_day(api: Api) -> None:
    habit = (await api.ada.post("/api/habits", json={"name": "Leer"})).json()
    path = f"/api/habits/{habit['id']}/checks/{day()}"
    assert (await api.ada.put(path)).status_code == 204
    assert (await api.ada.put(path)).status_code == 204  # Ticking twice changes nothing.
    assert [h["done"] for h in (await api.ada.get(f"/api/habits?day={day()}")).json()] == [True]
    assert [h["done"] for h in (await api.ada.get(f"/api/habits?day={day(1)}")).json()] == [False]
    assert (await api.ada.delete(path)).status_code == 204
    assert [h["done"] for h in (await api.ada.get(f"/api/habits?day={day()}")).json()] == [False]


# Training ------------------------------------------------------------------------------------

ROUTINE = {
    "name": "Tren superior",
    "weekdays": [4, 1, 1],
    "target_minutes": 45,
    "exercises": [
        {"name": "Press de banca", "sets": 4, "reps": "8-10", "rest_seconds": 90},
        {"name": "Remo", "sets": 4, "reps": "10"},
    ],
}


async def test_a_routine_is_replaced_with_its_exercises_in_order(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=ROUTINE)).json()
    changed = {**ROUTINE, "exercises": [{"name": "Dominadas", "sets": 3, "reps": "al fallo"}]}
    assert (await api.ada.put(f"/api/routines/{routine['id']}", json=changed)).status_code == 200
    [stored] = (await api.ada.get("/api/routines")).json()
    assert stored["weekdays"] == [1, 4]
    assert [exercise["name"] for exercise in stored["exercises"]] == ["Dominadas"]


async def test_a_workout_survives_the_deletion_of_its_routine(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=ROUTINE)).json()
    workout = {"routine_id": routine["id"], "day": day(), "title": "Tren superior", "minutes": 44}
    assert (await api.ada.post("/api/workouts", json=workout)).status_code == 201
    assert (await api.ada.delete(f"/api/routines/{routine['id']}")).status_code == 204
    [kept] = (await api.ada.get(f"/api/workouts?start={day()}&end={day()}")).json()
    assert (kept["title"], kept["routine_id"]) == ("Tren superior", None)


async def test_a_workout_needs_a_routine_that_exists(api: Api) -> None:
    workout = {"routine_id": 999, "day": day(), "title": "Fantasma"}
    assert (await api.ada.post("/api/workouts", json=workout)).status_code == 404


async def test_there_is_one_measurement_per_day(api: Api) -> None:
    assert (
        await api.ada.put(f"/api/measurements/{day()}", json={"weight_kg": 73.4})
    ).status_code == 200
    corrected = {"weight_kg": 73.1, "waist_cm": 86.5, "note": "En ayunas"}
    assert (await api.ada.put(f"/api/measurements/{day()}", json=corrected)).status_code == 200
    assert (await api.ada.get("/api/measurements")).json() == [{"day": day(), **corrected}]
    assert (
        await api.ada.put(f"/api/measurements/{day(1)}", json={"note": "Nada"})
    ).status_code == 422


# Meals ---------------------------------------------------------------------------------------

LENTILS = {
    "name": "Lentejas",
    "meal_types": ["lunch"],
    "ingredients": [
        {"name": "Lentejas", "quantity": 90, "unit": "g"},
        {"name": "Zanahoria", "quantity": 1, "unit": "ud"},
        {"name": "Pimentón"},
    ],
}


async def shopping(api: Api, week: str | None = None) -> dict[str, dict[str, object]]:
    response = await api.ada.get(f"/api/shopping/{week or day()}")
    assert response.status_code == 200
    return {line["name"]: line for line in response.json()["lines"]}


async def test_the_shopping_list_is_the_menu_minus_the_pantry(api: Api) -> None:
    recipe = (await api.ada.post("/api/recipes", json=LENTILS)).json()
    plan = {"recipe_id": recipe["id"], "servings": 2}
    assert (await api.ada.put(f"/api/meals/{day()}/lunch", json=plan)).status_code == 200
    # A second portion, already cooked: nothing to buy for it.
    cooked = {"recipe_id": recipe["id"], "prepared": True}
    assert (await api.ada.put(f"/api/meals/{day(1)}/lunch", json=cooked)).status_code == 200
    # Next week's meals are next week's list.
    assert (await api.ada.put(f"/api/meals/{day(7)}/lunch", json=plan)).status_code == 200
    await api.ada.post("/api/pantry", json={"name": "lentejas", "quantity": 100, "unit": "g"})

    lines = await shopping(api)
    assert (lines["Lentejas"]["needed"], lines["Lentejas"]["to_buy"]) == (180, 80)
    assert (lines["Zanahoria"]["needed"], lines["Zanahoria"]["to_buy"]) == (2, 2)
    assert lines["Pimentón"]["to_buy"] is None
    assert lines["Lentejas"]["recipes"] == ["Lentejas"]


async def test_a_tick_on_the_shopping_list_survives_a_change_of_menu(api: Api) -> None:
    recipe = (await api.ada.post("/api/recipes", json=LENTILS)).json()
    await api.ada.put(f"/api/meals/{day()}/lunch", json={"recipe_id": recipe["id"]})
    key = (await shopping(api))["Zanahoria"]["key"]
    tick = {"key": key, "checked": True}
    assert (await api.ada.put(f"/api/shopping/{day()}/checks", json=tick)).status_code == 204
    await api.ada.put(f"/api/meals/{day(2)}/dinner", json={"recipe_id": recipe["id"]})
    lines = await shopping(api)
    assert (lines["Zanahoria"]["checked"], lines["Zanahoria"]["needed"]) == (True, 2)
    assert not lines["Lentejas"]["checked"]


async def test_the_list_has_lines_of_ones_own(api: Api) -> None:
    extra = (await api.ada.post(f"/api/shopping/{day()}/extras", json={"name": "Café"})).json()
    bought = {"name": "Café", "checked": True}
    assert (
        await api.ada.put(f"/api/shopping/extras/{extra['id']}", json=bought)
    ).status_code == 200
    assert (await api.ada.get(f"/api/shopping/{day()}")).json()["extras"] == [{**extra, **bought}]
    assert (await api.ada.get(f"/api/shopping/{day(7)}")).json()["extras"] == []


async def test_a_week_is_named_by_its_monday(api: Api) -> None:
    assert (await api.ada.get(f"/api/shopping/{day(2)}")).status_code == 422


async def test_a_meal_needs_a_recipe_or_a_title(api: Api) -> None:
    assert (await api.ada.put(f"/api/meals/{day()}/dinner", json={})).status_code == 422
    free = {"title": "Cena fuera"}
    assert (await api.ada.put(f"/api/meals/{day()}/dinner", json=free)).status_code == 200


async def test_a_planned_meal_keeps_the_name_of_a_deleted_recipe(api: Api) -> None:
    recipe = (await api.ada.post("/api/recipes", json=LENTILS)).json()
    await api.ada.put(f"/api/meals/{day()}/lunch", json={"recipe_id": recipe["id"]})
    assert (await api.ada.delete(f"/api/recipes/{recipe['id']}")).status_code == 204
    [meal] = (await api.ada.get(f"/api/meals?start={day()}&end={day()}")).json()
    assert (meal["recipe_id"], meal["title"]) == (None, "Lentejas")


async def test_the_pantry_has_one_line_per_item_and_unit(api: Api) -> None:
    rice = {"name": "Arroz", "quantity": 500, "unit": "g"}
    assert (await api.ada.post("/api/pantry", json=rice)).status_code == 201
    assert (await api.ada.post("/api/pantry", json={**rice, "name": "arroz"})).status_code == 409
    assert (await api.ada.post("/api/pantry", json={**rice, "unit": "paquete"})).status_code == 201


# Finance -------------------------------------------------------------------------------------


async def account(api: Api, name: str, kind: str, values: dict[str, int]) -> int:
    created = await api.ada.post("/api/accounts", json={"name": name, "kind": kind})
    assert created.status_code == 201
    account_id = created.json()["id"]
    for when, cents in values.items():
        saved = await api.ada.put(
            f"/api/accounts/{account_id}/values/{when}", json={"value_cents": cents}
        )
        assert saved.status_code == 200
    return account_id


async def test_net_worth_subtracts_debts_and_has_a_history(api: Api) -> None:
    await account(api, "Ahorro", "cash", {day(-30): 1_000_00, day(): 1_200_00})
    await account(api, "Fondo", "investment", {day(-10): 5_000_00})
    await account(api, "Préstamo", "debt", {day(-30): 800_00})
    old = await account(api, "Cuenta cerrada", "cash", {day(-30): 999_00})
    archived = {"name": "Cuenta cerrada", "kind": "cash", "archived": True}
    assert (await api.ada.put(f"/api/accounts/{old}", json=archived)).status_code == 204

    summary = (await api.ada.get("/api/finance/summary?month=2026-11")).json()
    assert (summary["assets_cents"], summary["debts_cents"]) == (6_200_00, 800_00)
    assert summary["net_worth_cents"] == 5_400_00
    # Each day takes every account at its latest value by then.
    # The split leaves the rest (here the debt) to the difference with the total.
    assert summary["history"] == [
        {
            "day": day(-30),
            "value_cents": 200_00,
            "cash_cents": 1_000_00,
            "investment_cents": 0,
            "pension_cents": 0,
        },
        {
            "day": day(-10),
            "value_cents": 5_200_00,
            "cash_cents": 1_000_00,
            "investment_cents": 5_000_00,
            "pension_cents": 0,
        },
        {
            "day": day(),
            "value_cents": 5_400_00,
            "cash_cents": 1_200_00,
            "investment_cents": 5_000_00,
            "pension_cents": 0,
        },
    ]


async def test_an_account_says_what_was_put_into_it_and_movements_never_change_its_value(
    api: Api,
) -> None:
    fund = await account(api, "Fondo", "investment", {day(-10): 5_000_00})
    plan = await account(api, "Plan", "pension", {})
    movements = [
        {"description": "Aportación", "amount_cents": 3_000_00, "kind": "investment"},
        {"description": "Otra aportación", "amount_cents": 500_00, "kind": "investment"},
        {"description": "Rescate", "amount_cents": 200_00, "kind": "withdrawal"},
        # Only investments and withdrawals count: an expense paid from it is not a contribution.
        {"description": "Comisión", "amount_cents": 9_00, "kind": "expense"},
    ]
    for movement in movements:
        body = {"day": day(-3), "account_id": fund, **movement}
        assert (await api.ada.post("/api/transactions", json=body)).status_code == 201
    # One that came in a bank's file and was linked here counts too, and does not make the
    # fund an account files are imported into.
    file = {
        "rows": [
            {
                "day": day(-2),
                "description": "Del banco",
                "amount_cents": 100_00,
                "kind": "investment",
            }
        ]
    }
    assert (await api.ada.post("/api/transactions/import", json=file)).status_code == 201
    listed = (await api.ada.get("/api/transactions?month=2026-11")).json()
    imported = next(t for t in listed if t["description"] == "Del banco")
    moved = await api.ada.put(
        f"/api/transactions/{imported['id']}", json={**imported, "account_id": fund}
    )
    assert moved.status_code == 200
    # One that is linked to no account counts for none.
    loose = {"day": day(-3), "description": "Suelta", "amount_cents": 1_00, "kind": "investment"}
    assert (await api.ada.post("/api/transactions", json=loose)).status_code == 201

    accounts = {a["id"]: a for a in (await api.ada.get("/api/accounts")).json()}
    assert accounts[fund]["contributed_cents"] == 3_400_00
    assert accounts[fund]["imported_until"] is None
    # Unknown, not zero, while nothing is linked.
    assert accounts[plan]["contributed_cents"] is None
    # Writing movements down changed no value.
    assert (accounts[fund]["value_cents"], accounts[plan]["value_cents"]) == (5_000_00, None)
    values = (await api.ada.get(f"/api/accounts/{fund}/values")).json()
    assert values == [{"day": day(-10), "value_cents": 5_000_00, "approximate": False}]


async def test_the_values_of_several_accounts_are_saved_at_once_or_not_at_all(api: Api) -> None:
    cash = await account(api, "Cuenta", "cash", {day(): 100_00})
    fund = await account(api, "Fondo", "investment", {})
    body = {
        "values": [
            {"account_id": cash, "value_cents": 250_00},
            {"account_id": fund, "value_cents": 4_000_00, "approximate": True},
        ]
    }
    assert (await api.ada.put(f"/api/account-values/{day()}", json=body)).status_code == 204
    accounts = {a["id"]: a for a in (await api.ada.get("/api/accounts")).json()}
    # The day's value is replaced, as when saving one account on its own.
    assert (accounts[cash]["value_cents"], accounts[cash]["approximate"]) == (250_00, False)
    assert (accounts[fund]["value_cents"], accounts[fund]["approximate"]) == (4_000_00, True)
    assert len((await api.ada.get(f"/api/accounts/{cash}/values")).json()) == 1

    # One account that does not exist: nothing is saved.
    broken = {
        "values": [
            {"account_id": cash, "value_cents": 1},
            {"account_id": 999_999, "value_cents": 1},
        ]
    }
    assert (await api.ada.put(f"/api/account-values/{day()}", json=broken)).status_code == 404
    again = {a["id"]: a for a in (await api.ada.get("/api/accounts")).json()}
    assert again[cash]["value_cents"] == 250_00
    assert (
        await api.ada.put(f"/api/account-values/{day()}", json={"values": []})
    ).status_code == 422
    huge = {"values": [{"account_id": 2**63, "value_cents": 1}]}
    assert (await api.ada.put(f"/api/account-values/{day()}", json=huge)).status_code == 422


async def test_the_history_tells_pensions_apart_from_cash_and_investments(api: Api) -> None:
    await account(api, "Cuenta", "cash", {day(-5): 100_00})
    await account(api, "Fondo", "investment", {day(-5): 200_00})
    await account(api, "Plan", "pension", {day(-5): 400_00, day(): 450_00})
    await account(api, "Monedas", "crypto", {day(-5): 30_00})
    history = (await api.ada.get("/api/finance/summary?month=2026-11")).json()["history"]
    assert history == [
        {
            "day": day(-5),
            "value_cents": 730_00,
            "cash_cents": 100_00,
            "investment_cents": 200_00,
            "pension_cents": 400_00,
        },
        {
            "day": day(),
            "value_cents": 780_00,
            "cash_cents": 100_00,
            "investment_cents": 200_00,
            "pension_cents": 450_00,
        },
    ]


async def test_only_expenses_minus_refunds_count_as_spending(api: Api) -> None:
    categories = {c["name"]: c for c in (await api.ada.get("/api/categories")).json()}
    food = categories["Alimentación"]
    budget = {**food, "monthly_budget_cents": 300_00}
    assert (await api.ada.put(f"/api/categories/{food['id']}", json=budget)).status_code == 200
    movements = [
        {"description": "Supermercado", "amount_cents": 80_00, "category_id": food["id"]},
        {
            "description": "Devolución",
            "amount_cents": 10_00,
            "kind": "refund",
            "category_id": food["id"],
        },
        {"description": "Nómina", "amount_cents": 2_000_00, "kind": "income"},
        {"description": "Aportación al fondo", "amount_cents": 300_00, "kind": "investment"},
        {"description": "Traspaso al ahorro", "amount_cents": 500_00, "kind": "transfer"},
        {"description": "Regalo", "amount_cents": 25_00},
    ]
    for movement in movements:
        created = await api.ada.post("/api/transactions", json={"day": day(-3), **movement})
        assert created.status_code == 201
    await api.ada.post(
        "/api/transactions",
        json={"day": day(1), "description": "Diciembre", "amount_cents": 1_00},
    )

    spending = (await api.ada.get("/api/finance/summary?month=2026-11")).json()["spending"]
    assert (spending["spent_cents"], spending["income_cents"]) == (95_00, 2_000_00)
    assert spending["budget_cents"] == 300_00
    by_name = {c["name"]: c["spent_cents"] for c in spending["by_category"]}
    assert (by_name["Alimentación"], by_name["Sin categoría"], by_name["Ocio"]) == (70_00, 25_00, 0)
    assert len((await api.ada.get("/api/transactions?month=2026-11")).json()) == 6


async def test_a_new_account_starts_with_categories_and_no_duplicates(api: Api) -> None:
    names = [c["name"] for c in (await api.ada.get("/api/categories")).json()]
    assert names[:2] == ["Vivienda", "Alimentación"]
    assert (await api.ada.post("/api/categories", json={"name": "vivienda"})).status_code == 409


# Profile and the home screen -----------------------------------------------------------------


async def test_the_profile_rejects_an_unknown_time_zone(api: Api) -> None:
    assert (await api.ada.get("/api/profile")).json()["timezone"] is None
    madrid = {"display_name": "Ada", "timezone": "Europe/Madrid", "height_cm": 170}
    saved = await api.ada.put("/api/profile", json=madrid)
    assert saved.status_code == 200
    assert (saved.json()["email"], saved.json()["timezone"]) == ("ada@example.com", "Europe/Madrid")
    assert (await api.ada.put("/api/profile", json={"timezone": "Mars/Olympus"})).status_code == 422


async def test_the_profile_keeps_notes_for_assistants(api: Api) -> None:
    assert (await api.ada.get("/api/profile")).json()["assistant_notes"] == ""
    notes = "Cocino para tres. Nada de picante entre semana."
    saved = await api.ada.put("/api/profile", json={"assistant_notes": f"  {notes}\n"})
    assert saved.status_code == 200
    assert saved.json()["assistant_notes"] == notes
    assert (await api.ada.get("/api/profile")).json()["assistant_notes"] == notes
    # They are ada's alone.
    assert (await api.bob.get("/api/profile")).json()["assistant_notes"] == ""
    too_long = {"assistant_notes": "x" * 8001}
    assert (await api.ada.put("/api/profile", json=too_long)).status_code == 422
    assert (await api.ada.get("/api/profile")).json()["assistant_notes"] == notes


async def test_today_gathers_every_area(api: Api) -> None:
    await api.ada.put("/api/profile", json={"display_name": "Ada"})
    await api.ada.post("/api/tasks", json={"title": "Atrasada", "due_on": day(-2)})
    await api.ada.post("/api/tasks", json={"title": "Futura", "due_on": day(3)})
    await api.ada.post(
        "/api/events", json={"title": "Fisio", "starts_on": day(), "start_time": "18:30"}
    )
    await api.ada.post("/api/habits", json={"name": "Leer"})
    await api.ada.put(f"/api/meals/{day()}/dinner", json={"title": "Tortilla"})
    gym = (await api.ada.post("/api/routines", json=ROUTINE)).json()
    knee = (await api.ada.post("/api/routines", json={"name": "Rodilla", "weekdays": [1]})).json()
    await api.ada.post("/api/routines", json={"name": "Martes", "weekdays": [2]})
    await api.ada.post(
        "/api/workouts", json={"routine_id": knee["id"], "day": day(), "title": "Rodilla"}
    )
    await api.ada.post("/api/workouts", json={"day": day(), "title": "Paseo"})
    await api.ada.put(f"/api/measurements/{day(-1)}", json={"weight_kg": 73})
    await api.ada.post(
        "/api/transactions", json={"day": day(), "description": "Café", "amount_cents": 150}
    )

    today = (await api.ada.get(f"/api/today?date={day()}")).json()
    assert (today["date"], today["display_name"]) == (day(), "Ada")
    assert [task["title"] for task in today["tasks"]] == ["Atrasada"]
    assert today["open_task_count"] == 2
    assert [event["title"] for event in today["events"]] == ["Fisio"]
    assert [habit["name"] for habit in today["habits"]] == ["Leer"]
    assert [meal["title"] for meal in today["meals"]] == ["Tortilla"]
    # Each routine is done or pending on its own: logging the knee routine leaves the gym pending.
    routines = {routine["id"]: routine for routine in today["routines"]}
    assert set(routines) == {gym["id"], knee["id"]}
    assert routines[gym["id"]]["workout"] is None
    assert routines[knee["id"]]["workout"]["title"] == "Rodilla"
    assert [workout["title"] for workout in today["other_workouts"]] == ["Paseo"]
    assert today["weight"]["weight_kg"] == 73
    assert today["spending"] == {"month": "2026-11", "spent_cents": 150, "budget_cents": None}


# Context notes -------------------------------------------------------------------------------

NOTE = {"slug": "como-trabajo", "title": " Cómo trabajo ", "body": "# Horario\n\nDe 8 a 15."}


async def test_a_note_is_created_read_replaced_and_deleted_by_its_slug(api: Api) -> None:
    created = await api.ada.post("/api/notes", json=NOTE)
    assert created.status_code == 201
    note = created.json()
    assert (note["slug"], note["title"], note["body"]) == (
        "como-trabajo",
        "Cómo trabajo",
        NOTE["body"],
    )

    assert (await api.ada.get("/api/notes/como-trabajo")).json() == note
    renamed = {**NOTE, "slug": "horario", "body": "De 9 a 17."}
    replaced = await api.ada.put("/api/notes/como-trabajo", json=renamed)
    assert replaced.status_code == 200
    assert replaced.json()["body"] == "De 9 a 17."
    assert replaced.json()["updated_at"] >= note["updated_at"]
    assert (await api.ada.get("/api/notes/como-trabajo")).status_code == 404
    assert (await api.ada.get("/api/notes/horario")).json()["slug"] == "horario"

    assert (await api.ada.delete("/api/notes/horario")).status_code == 204
    assert (await api.ada.get("/api/notes/horario")).status_code == 404
    assert (await api.ada.delete("/api/notes/horario")).status_code == 404
    assert (await api.ada.put("/api/notes/horario", json=NOTE)).status_code == 404


async def test_a_slug_is_unique_per_account_and_well_formed(api: Api) -> None:
    assert (await api.ada.post("/api/notes", json=NOTE)).status_code == 201
    assert (await api.ada.post("/api/notes", json=NOTE)).status_code == 409
    other = {**NOTE, "slug": "otra"}
    assert (await api.ada.post("/api/notes", json=other)).status_code == 201
    assert (await api.ada.put("/api/notes/otra", json=NOTE)).status_code == 409
    # Another account may use the same slug.
    assert (await api.bob.post("/api/notes", json=NOTE)).status_code == 201
    for slug in ("Con-Mayusculas", "dos--guiones", "-borde", "con espacio", ""):
        assert (await api.ada.post("/api/notes", json={**NOTE, "slug": slug})).status_code == 422
    assert (await api.ada.get("/api/notes/No_Valido")).status_code == 422
    blank = {**NOTE, "slug": "en-blanco", "title": "   "}
    assert (await api.ada.post("/api/notes", json=blank)).status_code == 422
    assert (await api.ada.post("/api/import", json={"notes": [blank]})).status_code == 422


async def test_the_list_of_notes_leaves_their_text_out(api: Api) -> None:
    await api.ada.post("/api/notes", json={**NOTE, "slug": "b", "title": "Plan"})
    await api.ada.post("/api/notes", json={**NOTE, "slug": "a", "title": "Contrato"})
    listed = (await api.ada.get("/api/notes")).json()
    assert [(n["slug"], n["title"]) for n in listed] == [("a", "Contrato"), ("b", "Plan")]
    assert all(set(n) == {"slug", "title", "updated_at"} for n in listed)
