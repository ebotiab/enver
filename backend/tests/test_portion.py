"""Servings to size (issue 10): the data that sizes a serving, the personal factor, its suggestion
and how to stretch a recipe, against a real PostgreSQL. The formula itself is `test_portions.py`."""

import datetime as dt
import shutil
from pathlib import Path

import asyncpg

from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate

from .conftest import Api

THIS_YEAR = dt.datetime.now(dt.UTC).year
SIZING = {
    "height_cm": 175,
    "birth_year": THIS_YEAR - 30,
    "sex": "male",
    "activity_level": "moderate",
}
MONDAY = "2026-11-30"


async def _profile(api: Api, **change: object) -> dict[str, object]:
    profile = (await api.ada.get("/api/profile")).json()
    saved = await api.ada.put("/api/profile", json={**profile, **change})
    assert saved.status_code == 200, saved.text
    return saved.json()


async def test_a_new_profile_has_a_whole_serving_and_no_sizing_data(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    assert profile["portion_factor"] == 1
    assert (profile["birth_year"], profile["sex"], profile["activity_level"]) == (None, None, None)


async def test_the_profile_keeps_the_sizing_data_and_the_factor(api: Api) -> None:
    await _profile(api, **SIZING, portion_factor=1.2)
    stored = (await api.ada.get("/api/profile")).json()
    assert {key: stored[key] for key in SIZING} == SIZING
    assert stored["portion_factor"] == 1.2
    # Bob's stays as it was.
    assert (await api.bob.get("/api/profile")).json()["portion_factor"] == 1


async def test_sizing_data_out_of_range_is_refused(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    for change in (
        {"sex": "other"},
        {"activity_level": "extreme"},
        {"birth_year": THIS_YEAR + 1},
        {"birth_year": 1899},
        {"portion_factor": 0},
        {"portion_factor": 0.1},
        {"portion_factor": 3.5},
        # A meal keeps one decimal of servings: so does the factor it starts with.
        {"portion_factor": 1.25},
    ):
        refused = await api.ada.put("/api/profile", json={**profile, **change})
        assert refused.status_code == 422, change


async def test_the_suggestion_says_what_is_missing(api: Api) -> None:
    portion = (await api.ada.get("/api/profile/portion")).json()
    assert portion["suggested"] is None
    assert portion["missing"] == ["weight", "height", "birth_year", "sex", "activity_level"]
    assert portion["portion_factor"] == 1
    assert portion["reference_kcal"] == 2000


async def test_the_suggestion_uses_the_last_weight_and_never_changes_the_factor(api: Api) -> None:
    await _profile(api, **SIZING)
    await api.ada.put("/api/measurements/2026-11-01", json={"weight_kg": 90})
    await api.ada.put("/api/measurements/2026-11-20", json={"weight_kg": 70})
    # A later measurement without a weight does not count as the last weight.
    await api.ada.put("/api/measurements/2026-11-25", json={"waist_cm": 80})

    portion = (await api.ada.get("/api/profile/portion")).json()
    assert portion["weight_kg"] == 70
    assert portion["weight_day"] == "2026-11-20"
    assert portion["age"] == 30
    assert (portion["resting_kcal"], portion["daily_kcal"]) == (1649, 2556)
    assert portion["suggested"] == 1.3
    assert portion["missing"] == []
    # Suggesting is not saving: the factor is still the person's.
    assert portion["portion_factor"] == 1
    assert (await api.ada.get("/api/profile")).json()["portion_factor"] == 1

    # A new weight changes the suggestion, never the saved factor.
    await api.ada.put("/api/measurements/2026-11-28", json={"weight_kg": 100})
    assert (await api.ada.get("/api/profile/portion")).json()["suggested"] == 1.5
    assert (await api.ada.get("/api/profile")).json()["portion_factor"] == 1


async def test_no_suggestion_under_18(api: Api) -> None:
    await _profile(api, **{**SIZING, "birth_year": THIS_YEAR - 15})
    await api.ada.put("/api/measurements/2026-11-20", json={"weight_kg": 55})
    portion = (await api.ada.get("/api/profile/portion")).json()
    assert portion["suggested"] is None
    assert portion["under_18"] is True


STRETCH = [
    {"name": "Arroz", "quantity": 60, "unit": "g"},
    {"name": "Huevo", "quantity": 1, "unit": ""},
    {"name": "Pan", "quantity": None, "unit": ""},
]


async def test_a_recipe_keeps_how_to_stretch_it(api: Api) -> None:
    created = await api.ada.post(
        "/api/recipes",
        json={
            "name": "Lentejas",
            "ingredients": [{"name": "Lentejas", "quantity": 80, "unit": "g"}],
            "stretch": STRETCH,
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["stretch"] == STRETCH
    listed = (await api.ada.get("/api/recipes")).json()
    assert listed[0]["stretch"] == STRETCH

    changed = await api.ada.put(
        f"/api/recipes/{created.json()['id']}", json={**created.json(), "stretch": STRETCH[:1]}
    )
    assert changed.json()["stretch"] == STRETCH[:1]
    assert (await api.ada.get("/api/recipes")).json()[0]["stretch"] == STRETCH[:1]
    # A blank name is refused, as for an ingredient, rather than stored and breaking the list.
    for field in ("stretch", "ingredients"):
        blank = await api.ada.post("/api/recipes", json={"name": "Mal", field: [{"name": "   "}]})
        assert blank.status_code == 422, field
    # A recipe written without it has nothing to stretch with.
    plain = await api.ada.post("/api/recipes", json={"name": "Tortilla"})
    assert plain.json()["stretch"] == []


async def test_what_stretches_a_recipe_is_never_bought_nor_taken_from_the_pantry(api: Api) -> None:
    recipe = (
        await api.ada.post(
            "/api/recipes",
            json={
                "name": "Lentejas",
                "ingredients": [{"name": "Lentejas", "quantity": 80, "unit": "g"}],
                "stretch": STRETCH,
            },
        )
    ).json()
    await api.ada.post("/api/pantry", json={"name": "Arroz", "quantity": 500, "unit": "g"})
    meal = (
        await api.ada.put(
            f"/api/meals/{MONDAY}/lunch", json={"recipe_id": recipe["id"], "servings": 1.3}
        )
    ).json()

    shopping = (await api.ada.get(f"/api/shopping/{MONDAY}")).json()
    assert [(line["name"], line["needed"]) for line in shopping["lines"]] == [("Lentejas", 104)]
    used = (await api.ada.post("/api/pantry/use", json={"meal_ids": [meal["id"]]})).json()
    assert [use["name"] for use in used["uses"]] == ["Lentejas"]
    pantry = (await api.ada.get("/api/pantry")).json()
    assert [(item["name"], item["quantity"]) for item in pantry] == [("Arroz", 500)]


async def test_the_sizing_and_the_stretch_travel_in_the_backup(api: Api) -> None:
    await _profile(api, **SIZING, portion_factor=1.2)
    await api.ada.post("/api/recipes", json={"name": "Lentejas", "stretch": STRETCH})
    exported = (await api.ada.get("/api/export")).json()
    assert exported["profile"]["portion_factor"] == 1.2
    assert exported["recipes"][0]["stretch"] == STRETCH

    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    profile = (await api.bob.get("/api/profile")).json()
    assert profile["portion_factor"] == 1.2
    assert {key: profile[key] for key in SIZING} == SIZING
    assert (await api.bob.get("/api/recipes")).json()[0]["stretch"] == STRETCH


async def test_an_older_backup_without_them_still_loads(api: Api) -> None:
    await _profile(api, display_name="Ada")
    exported = (await api.ada.get("/api/export")).json()
    for key in ("birth_year", "sex", "activity_level", "portion_factor"):
        del exported["profile"][key]
    exported["recipes"] = [{"id": 1, "name": "Antigua"}]
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    assert (await api.bob.get("/api/profile")).json()["portion_factor"] == 1
    assert (await api.bob.get("/api/recipes")).json()[0]["stretch"] == []


async def test_a_backup_without_them_keeps_the_serving_already_saved(api: Api) -> None:
    """The factor only changes when the person sets it: not when an older copy is loaded."""
    await api.bob.put("/api/profile", json={"display_name": "Bob"})
    exported = (await api.bob.get("/api/export")).json()
    for key in ("birth_year", "sex", "activity_level", "portion_factor"):
        del exported["profile"][key]
    await _profile(api, **SIZING, portion_factor=1.2)
    assert (await api.ada.post("/api/import", json=exported)).status_code == 200
    profile = (await api.ada.get("/api/profile")).json()
    assert profile["display_name"] == "Bob"
    assert profile["portion_factor"] == 1.2
    # What the copy does carry (the height, here empty) is loaded as always.
    new = ("birth_year", "sex", "activity_level")
    assert {key: profile[key] for key in new} == {key: SIZING[key] for key in new}
    assert profile["height_cm"] is None


async def test_the_migration_of_this_issue_keeps_the_rows_that_were_there(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    """Profiles and recipes written before 0022 keep everything and get a whole serving."""
    later = "0022_portions"
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem != later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    user = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    await db_conn.execute(
        "INSERT INTO profiles (user_id, display_name, height_cm) VALUES ($1, 'Ada', 170)", user.id
    )
    await db_conn.execute(
        "INSERT INTO recipes (user_id, name, notes) VALUES ($1, 'Antes', 'nota')", user.id
    )

    shutil.copy(MIGRATIONS_DIR / f"{later}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == [later]

    profile = await db_conn.fetchrow(
        "SELECT display_name, height_cm, birth_year, sex, activity_level, portion_factor"
        " FROM profiles WHERE user_id = $1",
        user.id,
    )
    assert profile is not None
    assert tuple(profile) == ("Ada", 170, None, None, None, 1)
    recipe = await db_conn.fetchrow("SELECT name, notes, stretch FROM recipes")
    assert recipe is not None
    assert tuple(recipe) == ("Antes", "nota", [])
