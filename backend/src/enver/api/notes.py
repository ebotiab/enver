"""Context notes: texts the person keeps for the assistants that act on their account.

One note per subject (how they work, a contract, a plan), found by its slug, a short name that
stays the same while the text changes. The body is Markdown. Listing returns only titles, slugs
and dates, so that an agent reads the one a task needs and not all of them.
"""

import datetime as dt
from typing import Annotated

import asyncpg
from fastapi import APIRouter, HTTPException, Path, status
from pydantic import BaseModel, Field, field_validator

from ..auth.deps import CurrentUser
from .common import fetch_one, not_found
from .deps import ConnectionDep

router = APIRouter(prefix="/notes", tags=["notes"])

SLUG_PATTERN = r"^[a-z0-9]+(-[a-z0-9]+)*$"
Slug = Annotated[str, Path(pattern=SLUG_PATTERN, max_length=80)]


class NoteInput(BaseModel):
    #: Short stable name: lowercase letters, digits and single hyphens, e.g. `how-i-work`.
    slug: str = Field(pattern=SLUG_PATTERN, max_length=80)
    title: str = Field(min_length=1, max_length=200)
    #: Markdown.
    body: str = Field(default="", max_length=100_000)

    @field_validator("title")
    @classmethod
    def _title_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("A note needs a title.")
        return value


class NoteSummary(BaseModel):
    slug: str
    title: str
    updated_at: dt.datetime


class Note(NoteSummary):
    body: str


def slug_taken() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "Another note already has this slug.")


@router.get("")
async def list_notes(user: CurrentUser, conn: ConnectionDep) -> list[NoteSummary]:
    """Your notes, without their text, by title."""
    rows = await conn.fetch(
        "SELECT slug, title, updated_at FROM context_notes WHERE user_id = $1 ORDER BY title, slug",
        user.id,
    )
    return [NoteSummary(**dict(row)) for row in rows]


@router.get("/{slug}")
async def get_note(slug: Slug, user: CurrentUser, conn: ConnectionDep) -> Note:
    row = await conn.fetchrow(
        "SELECT slug, title, body, updated_at FROM context_notes WHERE user_id = $1 AND slug = $2",
        user.id,
        slug,
    )
    if row is None:
        raise not_found("Note")
    return Note(**dict(row))


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_note(note: NoteInput, user: CurrentUser, conn: ConnectionDep) -> Note:
    try:
        row = await fetch_one(
            conn,
            """
            INSERT INTO context_notes (user_id, slug, title, body) VALUES ($1, $2, $3, $4)
            RETURNING slug, title, body, updated_at
            """,
            user.id,
            note.slug,
            note.title,
            note.body,
        )
    except asyncpg.UniqueViolationError:
        raise slug_taken() from None
    return Note(**dict(row))


@router.put("/{slug}")
async def update_note(slug: Slug, note: NoteInput, user: CurrentUser, conn: ConnectionDep) -> Note:
    """Replace a note; its slug may change too."""
    try:
        row = await conn.fetchrow(
            """
            UPDATE context_notes SET slug = $3, title = $4, body = $5, updated_at = now()
            WHERE user_id = $1 AND slug = $2
            RETURNING slug, title, body, updated_at
            """,
            user.id,
            slug,
            note.slug,
            note.title,
            note.body,
        )
    except asyncpg.UniqueViolationError:
        raise slug_taken() from None
    if row is None:
        raise not_found("Note")
    return Note(**dict(row))


@router.delete("/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(slug: Slug, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM context_notes WHERE user_id = $1 AND slug = $2 RETURNING id", user.id, slug
    )
    if deleted is None:
        raise not_found("Note")
