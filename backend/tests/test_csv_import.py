"""Importing movements from a bank's CSV: preview first, then save what was chosen."""

from .conftest import Api

CSV = """Tipo;Fecha;Concepto;Importe;Divisa;Estado
Pago con tarjeta;03/11/2026;Panadería Inventada;-12,50;EUR;COMPLETADO
Pago con tarjeta;04/11/2026;Librería Ficticia;-20,00;EUR;COMPLETADO
Transferencia;05/11/2026;Nómina Ejemplo;1.500,00;EUR;COMPLETADO
Pago con tarjeta;06/11/2026;Hotel Inventado;-80,00;USD;COMPLETADO
Pago con tarjeta;07/11/2026;Pendiente Ejemplo;-5,00;EUR;PENDIENTE
"""


async def preview(api: Api, text: str = CSV) -> dict:
    response = await api.ada.post("/api/transactions/import/preview", json={"text": text})
    assert response.status_code == 200, response.text
    return response.json()


async def test_the_preview_reads_the_file_and_saves_nothing(api: Api) -> None:
    result = await preview(api)

    assert result["skipped"] == 1
    assert [(r["day"], r["description"], r["amount_cents"], r["kind"]) for r in result["rows"]] == [
        ("2026-11-03", "Panadería Inventada", 1250, "expense"),
        ("2026-11-04", "Librería Ficticia", 2000, "expense"),
        ("2026-11-05", "Nómina Ejemplo", 150000, "income"),
        ("2026-11-06", "Hotel Inventado", 8000, "expense"),
    ]
    assert [r["selected"] for r in result["rows"]] == [True, True, True, False]
    assert result["rows"][3]["other_currency"] is True
    assert (await api.ada.get("/api/transactions?month=2026-11")).json() == []


async def test_a_movement_already_there_is_marked_and_not_selected(api: Api) -> None:
    existing = {"day": "2026-11-03", "description": "panadería  inventada", "amount_cents": 1250}
    assert (await api.ada.post("/api/transactions", json=existing)).status_code == 201
    # Bob's movements are not ada's duplicates.
    other = {"day": "2026-11-04", "description": "Librería Ficticia", "amount_cents": 2000}
    assert (await api.bob.post("/api/transactions", json=other)).status_code == 201

    rows = (await preview(api))["rows"]

    assert [(r["duplicate"], r["selected"]) for r in rows[:2]] == [(True, False), (False, True)]


async def test_the_category_proposed_is_the_last_one_chosen(api: Api) -> None:
    categories = {c["name"]: c["id"] for c in (await api.ada.get("/api/categories")).json()}
    first, second = list(categories.values())[:2]
    earlier = [
        {
            "day": "2026-10-01",
            "description": "Panadería Inventada",
            "amount_cents": 1,
            "category_id": first,
        },
        {
            "day": "2026-10-02",
            "description": "Librería Ficticia",
            "amount_cents": 1,
            "category_id": first,
        },
        {
            "day": "2026-10-03",
            "description": "Librería Ficticia",
            "amount_cents": 1,
            "category_id": second,
        },
    ]
    for movement in earlier:
        assert (await api.ada.post("/api/transactions", json=movement)).status_code == 201

    rows = (await preview(api))["rows"]

    # Filed under one category; filed under two, the later wins; never seen; income has none.
    assert [r["category_id"] for r in rows] == [first, second, None, None]


async def test_a_category_changed_while_importing_is_the_one_remembered(api: Api) -> None:
    first, second = [c["id"] for c in (await api.ada.get("/api/categories")).json()][:2]
    row = (await preview(api))["rows"][0]
    assert row["category_id"] is None
    saved = await api.ada.post(
        "/api/transactions/import", json={"rows": [{**row, "category_id": first}]}
    )
    assert saved.status_code == 201

    later = CSV.replace("03/11/2026", "20/11/2026")
    again = (await preview(api, later))["rows"][0]
    assert (again["category_id"], again["duplicate"]) == (first, False)
    changed = {"rows": [{**again, "category_id": second}]}
    assert (await api.ada.post("/api/transactions/import", json=changed)).status_code == 201

    third = (await preview(api, CSV.replace("03/11/2026", "25/11/2026")))["rows"][0]
    assert third["category_id"] == second
    # An older file imported afterwards is the latest choice, whatever its day.
    older = (await preview(api, CSV.replace("03/11/2026", "01/10/2026")))["rows"][0]
    back = {"rows": [{**older, "category_id": first}]}
    assert (await api.ada.post("/api/transactions/import", json=back)).status_code == 201
    assert (await preview(api, CSV.replace("03/11/2026", "26/11/2026")))["rows"][0][
        "category_id"
    ] == first


async def test_an_archived_category_is_not_proposed(api: Api) -> None:
    category = (await api.ada.get("/api/categories")).json()[0]
    earlier = {
        "day": "2026-10-01",
        "description": "Panadería Inventada",
        "amount_cents": 1,
        "category_id": category["id"],
    }
    assert (await api.ada.post("/api/transactions", json=earlier)).status_code == 201
    archived = {**category, "archived": True}
    assert (
        await api.ada.put(f"/api/categories/{category['id']}", json=archived)
    ).status_code == 200

    assert (await preview(api))["rows"][0]["category_id"] is None


async def test_a_file_is_imported_into_an_account_which_says_up_to_which_day(api: Api) -> None:
    account = (await api.ada.post("/api/accounts", json={"name": "Cuenta inventada"})).json()
    assert account["imported_until"] is None
    rows = [r for r in (await preview(api))["rows"] if r["selected"]]
    request = {"rows": rows, "account_id": account["id"]}
    assert (await api.ada.post("/api/transactions/import", json=request)).status_code == 201

    saved = (await api.ada.get("/api/transactions?month=2026-11")).json()
    assert {t["account_id"] for t in saved} == {account["id"]}
    (listed,) = (await api.ada.get("/api/accounts")).json()
    assert listed["imported_until"] == "2026-11-05"
    # A movement written by hand in the account does not move that day.
    by_hand = {
        "day": "2026-11-28",
        "description": "A mano",
        "amount_cents": 100,
        "account_id": account["id"],
    }
    created = await api.ada.post("/api/transactions", json=by_hand)
    assert (created.status_code, created.json()["account_id"]) == (201, account["id"])
    assert (await api.ada.get("/api/accounts")).json()[0]["imported_until"] == "2026-11-05"

    # Deleting the account leaves its movements, linked to none.
    assert (await api.ada.delete(f"/api/accounts/{account['id']}")).status_code == 204
    after = (await api.ada.get("/api/transactions?month=2026-11")).json()
    assert (len(after), {t["account_id"] for t in after}) == (4, {None})


async def test_a_movement_can_be_moved_to_an_account_and_out_of_it(api: Api) -> None:
    account = (await api.ada.post("/api/accounts", json={"name": "Cuenta inventada"})).json()
    movement = {"day": "2026-11-03", "description": "Inventado", "amount_cents": 100}
    created = (await api.ada.post("/api/transactions", json=movement)).json()
    assert created["account_id"] is None

    linked = await api.ada.put(
        f"/api/transactions/{created['id']}", json={**movement, "account_id": account["id"]}
    )
    assert (linked.status_code, linked.json()["account_id"]) == (200, account["id"])
    # A change that does not name the account keeps it; null takes it out.
    kept = await api.ada.put(f"/api/transactions/{created['id']}", json=movement)
    assert kept.json()["account_id"] == account["id"]
    (listed,) = (await api.ada.get("/api/transactions?month=2026-11")).json()
    assert listed["account_id"] == account["id"]
    unlinked = await api.ada.put(
        f"/api/transactions/{created['id']}", json={**movement, "account_id": None}
    )
    assert unlinked.json()["account_id"] is None


async def test_importing_saves_the_chosen_rows_as_csv_and_leaves_accounts_alone(api: Api) -> None:
    account = (await api.ada.post("/api/accounts", json={"name": "Corriente"})).json()
    value = f"/api/accounts/{account['id']}/values/2026-11-01"
    assert (await api.ada.put(value, json={"value_cents": 100_000})).status_code == 200
    category = (await api.ada.get("/api/categories")).json()[0]
    rows = (await preview(api))["rows"]
    chosen = [
        {**row, "category_id": category["id"] if row["kind"] == "expense" else None}
        for row in rows
        if row["selected"]
    ]
    chosen[2]["kind"] = "transfer"  # edited in the preview

    response = await api.ada.post("/api/transactions/import", json={"rows": chosen})

    assert response.status_code == 201
    assert response.json() == {"imported": 3}
    saved = (await api.ada.get("/api/transactions?month=2026-11")).json()
    assert sorted((t["description"], t["kind"], t["source"], t["category_id"]) for t in saved) == [
        ("Librería Ficticia", "expense", "csv", category["id"]),
        ("Nómina Ejemplo", "transfer", "csv", None),
        ("Panadería Inventada", "expense", "csv", category["id"]),
    ]
    (account_now,) = (await api.ada.get("/api/accounts")).json()
    assert (account_now["value_cents"], account_now["value_day"]) == (100_000, "2026-11-01")
    assert len((await api.ada.get(f"/api/accounts/{account['id']}/values")).json()) == 1


async def test_files_that_cannot_be_imported_say_why_and_save_nothing(api: Api) -> None:
    too_many = "Fecha;Concepto;Importe\n" + "03/11/2026;Algo;-1\n" * 1001
    cases = {
        "": "unreadable",
        "Fecha;Concepto\n03/11/2026;Algo\n": "missing_columns",
        "Fecha;Concepto;Importe\n03/11/2026;Algo;mucho\n": "bad_amount",
        too_many: "too_many_rows",
    }
    for text, code in cases.items():
        response = await api.ada.post("/api/transactions/import/preview", json={"text": text})
        assert response.status_code == 422
        assert response.json()["detail"]["code"] == code

    rows = [{"day": "2026-11-03", "description": "Algo", "amount_cents": 1}] * 1001
    assert (await api.ada.post("/api/transactions/import", json={"rows": rows})).status_code == 422
    assert (await api.ada.get("/api/transactions?month=2026-11")).json() == []


async def test_an_import_with_a_bad_row_saves_nothing(api: Api) -> None:
    category = (await api.bob.get("/api/categories")).json()[0]
    rows = [
        {"day": "2026-11-03", "description": "Buena", "amount_cents": 100},
        {
            "day": "2026-11-04",
            "description": "Ajena",
            "amount_cents": 100,
            "category_id": category["id"],
        },
    ]
    assert (await api.ada.post("/api/transactions/import", json={"rows": rows})).status_code == 404
    assert (await api.ada.get("/api/transactions?month=2026-11")).json() == []
