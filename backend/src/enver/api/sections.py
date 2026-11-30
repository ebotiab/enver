"""Sections of the supermarket: the shopping list grouped in the order of one's route.

Each account has its own sections, in order, and remembers which section each thing goes in by
its name (`shopping.name_key`), never by guessing. An account is given a few to start with
(`defaults.py`) the first time its list or its sections are opened, and only that once.
"""

import asyncpg
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, field_validator

from ..auth.deps import CurrentUser
from ..defaults import DEFAULT_SHOPPING_SECTIONS
from ..shopping import name_key
from .common import RowId, fetch_one, not_found
from .deps import ConnectionDep
from .profile import ensure_profile

router = APIRouter(prefix="/shopping-sections", tags=["meals"])


class ShoppingSectionInput(BaseModel):
    name: str = Field(min_length=1, max_length=60)

    @field_validator("name")
    @classmethod
    def _name_not_blank(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("A section needs a name.")
        return value


class ShoppingSection(ShoppingSectionInput):
    id: int
    #: Its place in the route, from 0.
    position: int


class SectionOrder(BaseModel):
    #: Every section of the account, each once, in the new order.
    ids: list[int] = Field(max_length=200)


class Assignment(BaseModel):
    #: The thing's name, as it appears in the list; remembered ignoring case and spaces.
    name: str = Field(min_length=1, max_length=200)
    #: Null takes it out of any section.
    section_id: int | None


def _name_taken() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "There is already a section with that name.")


async def ensure_sections(conn: asyncpg.Connection, user_id: int) -> None:
    """Give the account the default sections, once in its life (see the module docstring)."""
    await ensure_profile(conn, user_id)
    async with conn.transaction():
        given = await conn.fetchval(
            """
            UPDATE profiles SET shopping_sections_given = true
            WHERE user_id = $1 AND NOT shopping_sections_given
            RETURNING user_id
            """,
            user_id,
        )
        if given is None:
            return
        await conn.executemany(
            """
            INSERT INTO shopping_sections (user_id, name, position) VALUES ($1, $2, $3)
            ON CONFLICT DO NOTHING
            """,
            [(user_id, name, position) for position, name in enumerate(DEFAULT_SHOPPING_SECTIONS)],
        )


async def sections_for(conn: asyncpg.Connection, user_id: int) -> list[ShoppingSection]:
    """The account's sections in the order of its route (given the defaults the first time)."""
    await ensure_sections(conn, user_id)
    rows = await conn.fetch(
        "SELECT id, name, position FROM shopping_sections WHERE user_id = $1 ORDER BY position, id",
        user_id,
    )
    return [ShoppingSection(**dict(row)) for row in rows]


async def assignments_for(conn: asyncpg.Connection, user_id: int) -> dict[str, int]:
    """Which section each remembered name goes in: `name_key` to section id."""
    rows = await conn.fetch(
        "SELECT name_key, section_id FROM shopping_assignments WHERE user_id = $1", user_id
    )
    return {row["name_key"]: row["section_id"] for row in rows}


async def section_of(conn: asyncpg.Connection, user_id: int, name: str) -> int | None:
    """The section a name is filed under, if any."""
    return await conn.fetchval(
        "SELECT section_id FROM shopping_assignments WHERE user_id = $1 AND name_key = $2",
        user_id,
        name_key(name),
    )


@router.get("")
async def list_sections(user: CurrentUser, conn: ConnectionDep) -> list[ShoppingSection]:
    """The sections in the order of the route. The first visit gives a few to start with."""
    return await sections_for(conn, user.id)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_section(
    section: ShoppingSectionInput, user: CurrentUser, conn: ConnectionDep
) -> ShoppingSection:
    """Add a section at the end of the route."""
    await ensure_sections(conn, user.id)
    try:
        row = await fetch_one(
            conn,
            """
            INSERT INTO shopping_sections (user_id, name, position)
            VALUES ($1, $2, (SELECT COALESCE(MAX(position) + 1, 0)
                             FROM shopping_sections WHERE user_id = $1))
            RETURNING id, name, position
            """,
            user.id,
            section.name,
        )
    except asyncpg.UniqueViolationError:
        raise _name_taken() from None
    return ShoppingSection(**dict(row))


# These two come before `/{section_id}`, which would otherwise take their paths.


@router.put("/order", status_code=status.HTTP_204_NO_CONTENT)
async def reorder_sections(order: SectionOrder, user: CurrentUser, conn: ConnectionDep) -> None:
    """Put the sections in a new order: `ids` names every section of the account, each once."""
    owned = {
        row["id"]
        for row in await conn.fetch("SELECT id FROM shopping_sections WHERE user_id = $1", user.id)
    }
    if len(order.ids) != len(set(order.ids)) or set(order.ids) != owned:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The order must name every section once."
        )
    await conn.executemany(
        "UPDATE shopping_sections SET position = $3 WHERE id = $1 AND user_id = $2",
        [(section_id, user.id, position) for position, section_id in enumerate(order.ids)],
    )


@router.put("/assignments", status_code=status.HTTP_204_NO_CONTENT)
async def assign_section(assignment: Assignment, user: CurrentUser, conn: ConnectionDep) -> None:
    """File a thing under a section by its name, for every list from now on (null: none)."""
    key = name_key(assignment.name)
    if not key:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The name is empty.")
    if assignment.section_id is None:
        await conn.execute(
            "DELETE FROM shopping_assignments WHERE user_id = $1 AND name_key = $2", user.id, key
        )
        return
    owned = await conn.fetchval(
        "SELECT id FROM shopping_sections WHERE id = $1 AND user_id = $2",
        assignment.section_id,
        user.id,
    )
    if owned is None:
        raise not_found("Section")
    await conn.execute(
        """
        INSERT INTO shopping_assignments (user_id, name_key, section_id) VALUES ($1, $2, $3)
        ON CONFLICT (user_id, name_key) DO UPDATE SET section_id = EXCLUDED.section_id
        """,
        user.id,
        key,
        assignment.section_id,
    )


@router.put("/{section_id}")
async def rename_section(
    section_id: RowId, section: ShoppingSectionInput, user: CurrentUser, conn: ConnectionDep
) -> ShoppingSection:
    try:
        row = await conn.fetchrow(
            """
            UPDATE shopping_sections SET name = $3 WHERE id = $1 AND user_id = $2
            RETURNING id, name, position
            """,
            section_id,
            user.id,
            section.name,
        )
    except asyncpg.UniqueViolationError:
        raise _name_taken() from None
    if row is None:
        raise not_found("Section")
    return ShoppingSection(**dict(row))


@router.delete("/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_section(section_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a section. Nothing leaves the list: what was in it goes to no section."""
    deleted = await conn.fetchval(
        "DELETE FROM shopping_sections WHERE id = $1 AND user_id = $2 RETURNING id",
        section_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Section")
