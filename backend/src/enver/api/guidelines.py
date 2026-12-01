"""Training guidelines: what someone was told to keep in mind while training.

A physio's advice or a temporary restriction, from a day until another or until further notice,
about training in general or about some routines only. A guideline is a note to have in view: it
never pauses, blocks or changes a routine, and one about a routine never reaches the others.
Past ones stay as history.
"""

import datetime as dt
from typing import Annotated, Literal, Self

import asyncpg
from fastapi import APIRouter, status
from pydantic import BaseModel, Field, StringConstraints, model_validator

from ..auth.deps import CurrentUser
from .common import RowId, fetch_id, not_found
from .deps import ConnectionDep
from .profile import today_for

router = APIRouter(tags=["training"])


class GuidelineInput(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    body: str = Field(default="", max_length=4000)
    starts_on: dt.date
    #: The last day it applies; null: until further notice.
    ends_on: dt.date | None = None
    #: The routines it is about; empty: training in general.
    routine_ids: list[int] = Field(default_factory=list, max_length=60)

    @model_validator(mode="after")
    def _ends_after_it_starts(self) -> Self:
        if self.ends_on is not None and self.ends_on < self.starts_on:
            raise ValueError("A guideline cannot end before it starts.")
        self.routine_ids = sorted(set(self.routine_ids))
        return self


State = Literal["upcoming", "current", "past"]


class Guideline(GuidelineInput):
    id: int
    #: Whether it is about some routines; with `routine_ids` empty, they were all deleted, and it
    #: is not about training in general.
    for_routines: bool
    #: Where it stands today: not started yet, in force, or history.
    state: State


def state_on(day: dt.date, starts_on: dt.date, ends_on: dt.date | None) -> State:
    if day < starts_on:
        return "upcoming"
    if ends_on is not None and ends_on < day:
        return "past"
    return "current"


_ORDER = {"current": 0, "upcoming": 1, "past": 2}


async def _guidelines(
    conn: asyncpg.Connection, user_id: int, guideline_id: int | None = None
) -> list[Guideline]:
    rows = await conn.fetch(
        """
        SELECT g.id, g.title, g.body, g.starts_on, g.ends_on, g.for_routines,
               COALESCE(array_agg(r.routine_id ORDER BY r.routine_id)
                        FILTER (WHERE r.routine_id IS NOT NULL), '{}') AS routine_ids
        FROM guidelines g
        LEFT JOIN guideline_routines r ON r.guideline_id = g.id
        WHERE g.user_id = $1 AND ($2::BIGINT IS NULL OR g.id = $2)
        GROUP BY g.id
        ORDER BY g.starts_on DESC, g.id DESC
        """,
        user_id,
        guideline_id,
    )
    today = await today_for(conn, user_id)
    guidelines = [
        Guideline(**dict(row), state=state_on(today, row["starts_on"], row["ends_on"]))
        for row in rows
    ]
    # In force first, then the upcoming ones, then the history; each newest first (stable sort).
    return sorted(guidelines, key=lambda g: _ORDER[g.state])


async def _check_routines(conn: asyncpg.Connection, user_id: int, routine_ids: list[int]) -> None:
    if not routine_ids:
        return
    owned = await conn.fetchval(
        "SELECT count(*) FROM routines WHERE user_id = $1 AND id = ANY($2::BIGINT[])",
        user_id,
        routine_ids,
    )
    if owned != len(routine_ids):
        raise not_found("Routine")


async def _replace_routines(
    conn: asyncpg.Connection, guideline_id: int, routine_ids: list[int]
) -> None:
    await conn.execute("DELETE FROM guideline_routines WHERE guideline_id = $1", guideline_id)
    await conn.executemany(
        "INSERT INTO guideline_routines (guideline_id, routine_id) VALUES ($1, $2)",
        [(guideline_id, routine_id) for routine_id in routine_ids],
    )


async def _guideline(conn: asyncpg.Connection, user_id: int, guideline_id: int) -> Guideline:
    found = await _guidelines(conn, user_id, guideline_id)
    if not found:
        raise not_found("Guideline")
    return found[0]


@router.get("/guidelines")
async def list_guidelines(user: CurrentUser, conn: ConnectionDep) -> list[Guideline]:
    """Every guideline: those in force today first, then the upcoming ones, then the history."""
    return await _guidelines(conn, user.id)


@router.post("/guidelines", status_code=status.HTTP_201_CREATED)
async def create_guideline(
    guideline: GuidelineInput, user: CurrentUser, conn: ConnectionDep
) -> Guideline:
    async with conn.transaction():
        await _check_routines(conn, user.id, guideline.routine_ids)
        guideline_id = await fetch_id(
            conn,
            """
            INSERT INTO guidelines (user_id, title, body, starts_on, ends_on, for_routines)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id
            """,
            user.id,
            guideline.title,
            guideline.body,
            guideline.starts_on,
            guideline.ends_on,
            bool(guideline.routine_ids),
        )
        await _replace_routines(conn, guideline_id, guideline.routine_ids)
    return await _guideline(conn, user.id, guideline_id)


@router.put("/guidelines/{guideline_id}")
async def update_guideline(
    guideline_id: RowId, guideline: GuidelineInput, user: CurrentUser, conn: ConnectionDep
) -> Guideline:
    async with conn.transaction():
        updated = await conn.fetchval(
            """
            UPDATE guidelines
            SET title = $3, body = $4, starts_on = $5, ends_on = $6, for_routines = $7
            WHERE id = $1 AND user_id = $2
            RETURNING id
            """,
            guideline_id,
            user.id,
            guideline.title,
            guideline.body,
            guideline.starts_on,
            guideline.ends_on,
            bool(guideline.routine_ids),
        )
        if updated is None:
            raise not_found("Guideline")
        await _check_routines(conn, user.id, guideline.routine_ids)
        await _replace_routines(conn, guideline_id, guideline.routine_ids)
    return await _guideline(conn, user.id, guideline_id)


@router.delete("/guidelines/{guideline_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_guideline(guideline_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM guidelines WHERE id = $1 AND user_id = $2 RETURNING id", guideline_id, user.id
    )
    if deleted is None:
        raise not_found("Guideline")
