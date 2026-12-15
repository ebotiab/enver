"""Sections of the supermarket: the shopping list grouped in the order of one's route."""

from typing import Any

from enver.defaults import DEFAULT_SHOPPING_SECTIONS

from .conftest import Api

MONDAY = "2026-11-30"

SALAD = {
    "name": "Ensalada",
    "servings": 1,
    "ingredients": [
        {"name": "Tomate", "quantity": 2, "unit": "ud"},
        {"name": "Queso fresco", "quantity": 100, "unit": "g"},
        {"name": "Sal"},
    ],
}


async def sections(api: Api) -> list[dict[str, Any]]:
    response = await api.ada.get("/api/shopping-sections")
    assert response.status_code == 200
    return response.json()


async def shopping(api: Api, week: str = MONDAY) -> dict[str, Any]:
    response = await api.ada.get(f"/api/shopping/{week}")
    assert response.status_code == 200
    return response.json()


async def plan_salad(api: Api, day: str = MONDAY) -> None:
    recipe = (await api.ada.post("/api/recipes", json=SALAD)).json()
    await api.ada.put(f"/api/meals/{day}/lunch", json={"recipe_id": recipe["id"]})


def section_id(all_sections: list[dict[str, Any]], name: str) -> int:
    (found,) = [s for s in all_sections if s["name"] == name]
    return int(found["id"])


async def assign(api: Api, name: str, section: int | None) -> None:
    response = await api.ada.put(
        "/api/shopping-sections/assignments", json={"name": name, "section_id": section}
    )
    assert response.status_code == 204


async def test_an_account_gets_the_default_sections_once(api: Api) -> None:
    first = await sections(api)
    assert [s["name"] for s in first] == list(DEFAULT_SHOPPING_SECTIONS)
    assert [s["position"] for s in first] == list(range(len(DEFAULT_SHOPPING_SECTIONS)))
    # Opening the list does not add them again, and once all are deleted they stay deleted.
    assert (await shopping(api))["sections"] == first
    for section in first:
        assert (await api.ada.delete(f"/api/shopping-sections/{section['id']}")).status_code == 204
    assert await sections(api) == []
    assert (await shopping(api))["sections"] == []


async def test_an_account_gets_the_defaults_the_first_time_it_opens_its_list(api: Api) -> None:
    listed = await shopping(api)
    assert [s["name"] for s in listed["sections"]] == list(DEFAULT_SHOPPING_SECTIONS)
    assert await sections(api) == listed["sections"]


async def test_sections_deleted_stay_deleted_after_restoring_a_copy(api: Api) -> None:
    for section in await sections(api):
        await api.ada.delete(f"/api/shopping-sections/{section['id']}")
    exported = (await api.ada.get("/api/export")).json()
    assert (exported["shopping_sections"], exported["shopping_sections_given"]) == ([], True)
    restored = await api.ada.post("/api/import?replace=true", json=exported)
    assert restored.status_code == 200
    assert await sections(api) == []


async def test_a_copy_with_a_blank_section_name_is_refused(api: Api) -> None:
    document = {"format": "enver", "shopping_sections": [{"id": 1, "name": "   "}]}
    assert (await api.ada.post("/api/import", json=document)).status_code == 422


async def test_a_section_is_created_renamed_reordered_and_deleted(api: Api) -> None:
    for section in await sections(api):
        await api.ada.delete(f"/api/shopping-sections/{section['id']}")
    created = await api.ada.post("/api/shopping-sections", json={"name": " Panadería "})
    assert created.status_code == 201
    bread = created.json()
    assert (bread["name"], bread["position"]) == ("Panadería", 0)
    fruit = (await api.ada.post("/api/shopping-sections", json={"name": "Fruta"})).json()
    assert fruit["position"] == 1  # A new section goes at the end of the route.

    renamed = await api.ada.put(f"/api/shopping-sections/{bread['id']}", json={"name": "Pan"})
    assert renamed.status_code == 200
    assert renamed.json() == {**bread, "name": "Pan"}

    order = {"ids": [fruit["id"], bread["id"]]}
    assert (await api.ada.put("/api/shopping-sections/order", json=order)).status_code == 204
    assert [(s["name"], s["position"]) for s in await sections(api)] == [("Fruta", 0), ("Pan", 1)]

    assert (await api.ada.delete(f"/api/shopping-sections/{bread['id']}")).status_code == 204
    assert [s["name"] for s in await sections(api)] == ["Fruta"]
    assert (await api.ada.delete(f"/api/shopping-sections/{bread['id']}")).status_code == 404
    assert (
        await api.ada.put(f"/api/shopping-sections/{bread['id']}", json={"name": "Pan"})
    ).status_code == 404


async def test_names_are_unique_and_the_order_must_name_every_section(api: Api) -> None:
    all_sections = await sections(api)
    taken = await api.ada.post("/api/shopping-sections", json={"name": "despensa"})
    assert taken.status_code == 409
    other = all_sections[1]
    renamed = await api.ada.put(f"/api/shopping-sections/{other['id']}", json={"name": "DESPENSA"})
    assert renamed.status_code == 409
    assert (await api.ada.post("/api/shopping-sections", json={"name": "  "})).status_code == 422
    partial = {"ids": [s["id"] for s in all_sections[1:]]}
    assert (await api.ada.put("/api/shopping-sections/order", json=partial)).status_code == 422
    repeated = {"ids": [all_sections[0]["id"], *[s["id"] for s in all_sections[:-1]]]}
    assert (await api.ada.put("/api/shopping-sections/order", json=repeated)).status_code == 422
    assert await sections(api) == all_sections


async def test_each_line_says_its_section_and_the_list_comes_grouped(api: Api) -> None:
    await plan_salad(api)
    all_sections = await sections(api)
    fruit = section_id(all_sections, "Fruta y verdura")
    dairy = section_id(all_sections, "Lácteos y huevos")
    await assign(api, "tomate", fruit)
    await assign(api, " QUESO  fresco", dairy)

    listed = await shopping(api)
    by_name = {line["name"]: line for line in listed["lines"]}
    assert by_name["Tomate"]["section_id"] == fruit
    assert by_name["Queso fresco"]["section_id"] == dairy
    assert by_name["Sal"]["section_id"] is None
    groups = [
        (group["section_id"], group["name"], [line["name"] for line in group["lines"]])
        for group in listed["groups"]
    ]
    # In the order of the route, with what has no section last.
    assert groups == [
        (fruit, "Fruta y verdura", ["Tomate"]),
        (dairy, "Lácteos y huevos", ["Queso fresco"]),
        (None, "Sin sección", ["Sal"]),
    ]

    # Moving dairy before fruit moves its group too.
    ids = [s["id"] for s in all_sections]
    ids.remove(dairy)
    order = {"ids": [dairy, *ids]}
    assert (await api.ada.put("/api/shopping-sections/order", json=order)).status_code == 204
    names = [group["name"] for group in (await shopping(api))["groups"]]
    assert names == ["Lácteos y huevos", "Fruta y verdura", "Sin sección"]


async def test_a_line_covered_by_the_pantry_is_not_in_the_groups(api: Api) -> None:
    await plan_salad(api)
    await api.ada.post("/api/pantry", json={"name": "Sal"})
    listed = await shopping(api)
    grouped = [line["name"] for group in listed["groups"] for line in group["lines"]]
    assert "Sal" not in grouped
    (salt,) = [line for line in listed["lines"] if line["name"] == "Sal"]
    assert salt["covered"] is True


async def test_an_assignment_is_remembered_by_name_everywhere(api: Api) -> None:
    fruit = section_id(await sections(api), "Fruta y verdura")
    await plan_salad(api)
    await assign(api, "Tomate", fruit)
    # Another week, another recipe, and something added by hand with the same name.
    other_week = "2026-12-07"
    gazpacho = {
        "name": "Gazpacho",
        "ingredients": [{"name": "tomate ", "quantity": 1, "unit": "kg"}],
    }
    recipe = (await api.ada.post("/api/recipes", json=gazpacho)).json()
    await api.ada.put(f"/api/meals/{other_week}/dinner", json={"recipe_id": recipe["id"]})
    extra = (
        await api.ada.post(f"/api/shopping/{other_week}/extras", json={"name": "TOMATE"})
    ).json()
    assert extra["section_id"] == fruit

    listed = await shopping(api, other_week)
    assert [line["section_id"] for line in listed["lines"]] == [fruit]
    assert [e["section_id"] for e in listed["extras"]] == [fruit]

    # Taking it out of the section puts it back with no section.
    await assign(api, "tomate", None)
    assert [line["section_id"] for line in (await shopping(api, other_week))["lines"]] == [None]


async def test_deleting_a_section_moves_its_things_to_no_section(api: Api) -> None:
    await plan_salad(api)
    fruit = section_id(await sections(api), "Fruta y verdura")
    await assign(api, "Tomate", fruit)
    assert (await api.ada.delete(f"/api/shopping-sections/{fruit}")).status_code == 204
    listed = await shopping(api)
    assert {line["name"] for line in listed["lines"]} == {"Tomate", "Queso fresco", "Sal"}
    (tomato,) = [line for line in listed["lines"] if line["name"] == "Tomate"]
    assert tomato["section_id"] is None


async def test_an_assignment_needs_a_section_of_ones_own(api: Api) -> None:
    missing = {"name": "Tomate", "section_id": 999_999}
    assert (
        await api.ada.put("/api/shopping-sections/assignments", json=missing)
    ).status_code == 404


async def test_sections_and_assignments_travel_in_the_backup(api: Api) -> None:
    all_sections = await sections(api)
    fruit = section_id(all_sections, "Fruta y verdura")
    await assign(api, "Tomate", fruit)
    await api.ada.post("/api/shopping-sections", json={"name": "Mercado"})
    exported = (await api.ada.get("/api/export")).json()
    names = [s["name"] for s in exported["shopping_sections"]]
    assert names == [*DEFAULT_SHOPPING_SECTIONS, "Mercado"]
    assert exported["shopping_assignments"] == [{"name": "tomate", "section_id": fruit}]

    assert (await api.bob.post("/api/import?replace=true", json=exported)).status_code == 200
    copied = (await api.bob.get("/api/shopping-sections")).json()
    assert [s["name"] for s in copied] == names  # Not the defaults added on top.
    bob_fruit = section_id(copied, "Fruta y verdura")
    extra = (await api.bob.post(f"/api/shopping/{MONDAY}/extras", json={"name": "tomate"})).json()
    assert extra["section_id"] == bob_fruit

    # Emptied with `replace`, a copy without sections gives the defaults back on the next visit.
    emptied = await api.bob.post("/api/import?replace=true", json={"format": "enver"})
    assert emptied.status_code == 200
    again = (await api.bob.get("/api/shopping-sections")).json()
    assert [s["name"] for s in again] == list(DEFAULT_SHOPPING_SECTIONS)


async def test_a_bought_line_goes_to_the_end_of_its_section_and_comes_back(api: Api) -> None:
    salad = {
        "name": "Ensalada de huerta",
        "ingredients": [
            {"name": "Tomate", "quantity": 2, "unit": "ud"},
            {"name": "Lechuga", "quantity": 1, "unit": "ud"},
            {"name": "Pepino", "quantity": 1, "unit": "ud"},
        ],
    }
    recipe = (await api.ada.post("/api/recipes", json=salad)).json()
    await api.ada.put(f"/api/meals/{MONDAY}/lunch", json={"recipe_id": recipe["id"]})
    fruit = section_id(await sections(api), "Fruta y verdura")
    for name in ("Tomate", "Lechuga", "Pepino"):
        await assign(api, name, fruit)

    def walk(listed: dict[str, Any]) -> list[str]:
        (group,) = listed["groups"]
        return [line["name"] for line in group["lines"]]

    before = walk(await shopping(api))
    first = before[0]
    key = next(line["key"] for line in (await shopping(api))["lines"] if line["name"] == first)
    await api.ada.put(f"/api/shopping/{MONDAY}/checks", json={"key": key, "checked": True})
    assert walk(await shopping(api)) == [*before[1:], first]
    await api.ada.put(f"/api/shopping/{MONDAY}/checks", json={"key": key, "checked": False})
    assert walk(await shopping(api)) == before


async def test_things_added_by_hand_go_in_their_section(api: Api) -> None:
    await plan_salad(api)
    fruit = section_id(await sections(api), "Fruta y verdura")
    await assign(api, "Tomate", fruit)
    await assign(api, "Limones", fruit)
    lemons = (await api.ada.post(f"/api/shopping/{MONDAY}/extras", json={"name": "Limones"})).json()
    await api.ada.post(f"/api/shopping/{MONDAY}/extras", json={"name": "Pilas"})
    bought = (
        await api.ada.post(
            f"/api/shopping/{MONDAY}/extras", json={"name": "Limones", "checked": True}
        )
    ).json()

    listed = await shopping(api)
    (fruit_group,) = [g for g in listed["groups"] if g["section_id"] == fruit]
    # Bought ones last here too; "Pilas" has no section and stays out of the groups.
    assert [e["id"] for e in fruit_group["extras"]] == [lemons["id"], bought["id"]]
    assert all(e["name"] != "Pilas" for g in listed["groups"] for e in g["extras"])
    assert [e["name"] for e in listed["extras"]] == ["Limones", "Pilas", "Limones"]


async def pantry(api: Api) -> dict[str, int | None]:
    response = await api.ada.get("/api/pantry")
    assert response.status_code == 200
    return {item["name"]: item["section_id"] for item in response.json()}


async def test_a_pantry_item_says_the_section_its_name_is_filed_under(api: Api) -> None:
    fridge = section_id(await sections(api), "Lácteos y huevos")
    await assign(api, "queso fresco", fridge)
    # Whatever its unit and however it is written; what nobody filed has none.
    for item in (
        {"name": "Queso  Fresco", "quantity": 250, "unit": "g"},
        {"name": "queso fresco", "unit": "tarrina"},
        {"name": "Arroz", "quantity": 1, "unit": "kg"},
    ):
        created = await api.ada.post("/api/pantry", json=item)
        assert created.status_code == 201
        assert created.json()["section_id"] == (None if item["name"] == "Arroz" else fridge)
    assert await pantry(api) == {"Arroz": None, "Queso  Fresco": fridge, "queso fresco": fridge}


async def test_a_pantry_item_follows_its_name_and_its_section(api: Api) -> None:
    all_sections = await sections(api)
    fridge = section_id(all_sections, "Lácteos y huevos")
    await assign(api, "Yogur", fridge)
    bought = await api.ada.post("/api/pantry/restock", json={"name": "Yogur", "quantity": 4})
    assert bought.json()["section_id"] == fridge
    # Renamed, it goes where the new name is filed: here, nowhere.
    item = {"name": "Kéfir", "quantity": 4, "unit": ""}
    renamed = await api.ada.put(f"/api/pantry/{bought.json()['id']}", json=item)
    assert renamed.json()["section_id"] is None
    await assign(api, "Kéfir", fridge)
    assert await pantry(api) == {"Kéfir": fridge}
    # Filed under none again, or its section deleted: it has no section.
    await assign(api, "Kéfir", None)
    assert await pantry(api) == {"Kéfir": None}
    await assign(api, "Kéfir", fridge)
    assert (await api.ada.delete(f"/api/shopping-sections/{fridge}")).status_code == 204
    assert await pantry(api) == {"Kéfir": None}
