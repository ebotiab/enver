"""A recipe's emoji (issue 163): kept by the API, one emoji or nothing, carried by the backup, the
demo and the recipe search, and added to the recipes that existed without changing them."""

import shutil
from pathlib import Path

import asyncpg
import pytest

from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate
from enver.demo import demo_backup

from .conftest import Api, use_tool

STEW = {"name": "Guiso de prueba", "emoji": "🍲"}


async def test_a_recipe_keeps_its_emoji(api: Api) -> None:
    created = await api.ada.post("/api/recipes", json=STEW)
    assert created.status_code == 201, created.text
    assert created.json()["emoji"] == "🍲"
    assert (await api.ada.get("/api/recipes")).json()[0]["emoji"] == "🍲"

    recipe_id = created.json()["id"]
    changed = await api.ada.put(f"/api/recipes/{recipe_id}", json={**created.json(), "emoji": "🥘"})
    assert changed.json()["emoji"] == "🥘"
    assert (await api.ada.get("/api/recipes")).json()[0]["emoji"] == "🥘"

    cleared = await api.ada.put(f"/api/recipes/{recipe_id}", json={**created.json(), "emoji": ""})
    assert cleared.json()["emoji"] == ""
    assert (await api.ada.get("/api/recipes")).json()[0]["emoji"] == ""


async def test_a_recipe_written_without_an_emoji_has_none(api: Api) -> None:
    created = await api.ada.post("/api/recipes", json={"name": "Sin dibujo"})
    assert created.status_code == 201
    assert created.json()["emoji"] == ""


@pytest.mark.parametrize("emoji", ["Sopa", "🍲🍲", "🍲 rica", " ", "a", "<b>"])
async def test_an_emoji_that_is_not_one_emoji_is_refused(api: Api, emoji: str) -> None:
    refused = await api.ada.post("/api/recipes", json={**STEW, "emoji": emoji})
    assert refused.status_code == 422
    assert (await api.ada.get("/api/recipes")).json() == []

    created = (await api.ada.post("/api/recipes", json=STEW)).json()
    changed = await api.ada.put(f"/api/recipes/{created['id']}", json={**created, "emoji": emoji})
    assert changed.status_code == 422
    assert (await api.ada.get("/api/recipes")).json()[0]["emoji"] == "🍲"


async def test_the_backup_carries_the_emoji(api: Api) -> None:
    await api.ada.post("/api/recipes", json=STEW)
    exported = (await api.ada.get("/api/export")).json()
    assert exported["recipes"][0]["emoji"] == "🍲"

    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    assert (await api.bob.get("/api/recipes")).json()[0]["emoji"] == "🍲"


async def test_a_backup_made_before_emojis_still_imports(api: Api) -> None:
    await api.ada.post("/api/recipes", json=STEW)
    exported = (await api.ada.get("/api/export")).json()
    del exported["recipes"][0]["emoji"]

    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    assert (await api.bob.get("/api/recipes")).json()[0]["emoji"] == ""


async def test_the_recipe_search_tool_carries_the_emoji(api: Api) -> None:
    await api.ada.post("/api/recipes", json=STEW)
    found = await use_tool(api.ada, "search_recipes", {"text": "guiso"})
    assert found["recipes"][0]["emoji"] == "🍲"


def test_the_demo_has_recipes_with_a_saved_emoji_and_without() -> None:
    """Both ways a recipe gets its drawing can be seen: one saved, and one picked from the name."""
    saved = [bool(recipe.emoji) for recipe in demo_backup().recipes]
    assert any(saved)
    assert not all(saved)


async def test_the_migration_gives_existing_recipes_no_emoji_and_changes_nothing_else(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    later = "0027_recipe_emoji"
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem != later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    user = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    await db_conn.execute(
        "INSERT INTO recipes (user_id, name, minutes, steps, notes)"
        " VALUES ($1, 'Antes', 20, 'Un paso', 'nota')",
        user.id,
    )

    shutil.copy(MIGRATIONS_DIR / f"{later}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == [later]

    recipe = await db_conn.fetchrow("SELECT name, minutes, steps, notes, emoji FROM recipes")
    assert recipe is not None
    assert tuple(recipe) == ("Antes", 20, "Un paso", "nota", "")
    # The database itself refuses a text longer than any emoji.
    with pytest.raises(asyncpg.CheckViolationError):
        await db_conn.execute("UPDATE recipes SET emoji = repeat('x', 40)")
