"""The flat's list: things to do, to agree on or done, each one personal or common.

Part of the shared-expenses module (`profiles.shared_expenses`): the visor only shows it with the
module on. Everything is the account's own: the flatmates have no account and see nothing.
"""

from typing import Literal

from fastapi import APIRouter, status
from pydantic import BaseModel, Field, field_validator

from ..auth.deps import CurrentUser
from .common import RowId, fetch_id, not_found
from .deps import ConnectionDep

router = APIRouter(tags=["flat"])

FlatStatus = Literal["todo", "to_agree", "done"]
FlatScope = Literal["personal", "common"]


class FlatItemInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=2000)
    #: `todo` (to do), `to_agree` (to agree on with the flatmates) or `done`.
    status: FlatStatus = "todo"
    #: `personal` (one's own) or `common` (everyone's in the flat).
    scope: FlatScope = "common"

    @field_validator("title")
    @classmethod
    def _title_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("An item needs a title.")
        return value


class FlatItem(FlatItemInput):
    id: int


@router.get("/flat-items")
async def list_flat_items(user: CurrentUser, conn: ConnectionDep) -> list[FlatItem]:
    """The list: to do first, then to agree on, then done; each group in the order written."""
    rows = await conn.fetch(
        """
        SELECT id, title, notes, status, scope FROM flat_items
        WHERE user_id = $1
        ORDER BY array_position(ARRAY['todo', 'to_agree', 'done'], status), id
        """,
        user.id,
    )
    return [FlatItem(**dict(row)) for row in rows]


@router.post("/flat-items", status_code=status.HTTP_201_CREATED)
async def create_flat_item(item: FlatItemInput, user: CurrentUser, conn: ConnectionDep) -> FlatItem:
    item_id = await fetch_id(
        conn,
        """
        INSERT INTO flat_items (user_id, title, notes, status, scope)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id
        """,
        user.id,
        item.title,
        item.notes.strip(),
        item.status,
        item.scope,
    )
    return FlatItem(id=item_id, **item.model_dump(exclude={"notes"}), notes=item.notes.strip())


@router.put("/flat-items/{item_id}")
async def update_flat_item(
    item_id: RowId, item: FlatItemInput, user: CurrentUser, conn: ConnectionDep
) -> FlatItem:
    """Replace an item: its text, its state (to do, to agree on, done) or whose it is."""
    updated = await conn.fetchval(
        """
        UPDATE flat_items SET title = $3, notes = $4, status = $5, scope = $6
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        item_id,
        user.id,
        item.title,
        item.notes.strip(),
        item.status,
        item.scope,
    )
    if updated is None:
        raise not_found("Item")
    return FlatItem(id=item_id, **item.model_dump(exclude={"notes"}), notes=item.notes.strip())


@router.delete("/flat-items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_flat_item(item_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM flat_items WHERE id = $1 AND user_id = $2 RETURNING id", item_id, user.id
    )
    if deleted is None:
        raise not_found("Item")
