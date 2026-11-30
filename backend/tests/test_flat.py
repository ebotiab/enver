"""The flat's list: things to do, to agree on or done, each one personal or common."""

from .conftest import Api


async def test_an_item_is_created_edited_moved_between_states_and_deleted(api: Api) -> None:
    created = await api.ada.post(
        "/api/flat-items",
        json={"title": " Arreglar la persiana ", "notes": "La del salón", "scope": "common"},
    )
    assert created.status_code == 201
    item = created.json()
    assert item == {
        "id": item["id"],
        "title": "Arreglar la persiana",
        "notes": "La del salón",
        "status": "todo",
        "scope": "common",
    }
    assert (await api.ada.get("/api/flat-items")).json() == [item]

    path = f"/api/flat-items/{item['id']}"
    for status in ("to_agree", "done", "todo"):
        changed = await api.ada.put(path, json={**item, "status": status, "scope": "personal"})
        assert changed.status_code == 200
        assert (changed.json()["status"], changed.json()["scope"]) == (status, "personal")
    assert (await api.ada.get("/api/flat-items")).json()[0]["status"] == "todo"

    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.get("/api/flat-items")).json() == []
    assert (await api.ada.delete(path)).status_code == 404
    assert (await api.ada.put(path, json=item)).status_code == 404


async def test_the_list_comes_by_state_then_in_the_order_written(api: Api) -> None:
    for title, status in (
        ("Hecha", "done"),
        ("Primera", "todo"),
        ("Acordar", "to_agree"),
        ("Segunda", "todo"),
    ):
        await api.ada.post("/api/flat-items", json={"title": title, "status": status})
    titles = [item["title"] for item in (await api.ada.get("/api/flat-items")).json()]
    assert titles == ["Primera", "Segunda", "Acordar", "Hecha"]


async def test_an_item_needs_a_title_and_a_known_state_and_scope(api: Api) -> None:
    for body in (
        {"title": "   "},
        {"title": "Algo", "status": "maybe"},
        {"title": "Algo", "scope": "everyone"},
    ):
        assert (await api.ada.post("/api/flat-items", json=body)).status_code == 422
    assert (await api.ada.get("/api/flat-items")).json() == []


async def test_the_list_travels_in_the_backup(api: Api) -> None:
    await api.ada.post(
        "/api/flat-items", json={"title": "Turnos de limpieza", "status": "to_agree"}
    )
    exported = (await api.ada.get("/api/export")).json()
    assert exported["flat_items"] == [
        {"title": "Turnos de limpieza", "notes": "", "status": "to_agree", "scope": "common"}
    ]
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    (copied,) = (await api.bob.get("/api/flat-items")).json()
    assert (copied["title"], copied["status"]) == ("Turnos de limpieza", "to_agree")
    replaced = await api.ada.post("/api/import?replace=true", json={"format": "enver"})
    assert replaced.status_code == 200
    assert (await api.ada.get("/api/flat-items")).json() == []
