"""Copying the menu: the chosen days of one week into another, and templates of a week.

Planning every week from scratch is tiring when most of it repeats, but copying always the week
before makes the menu monotonous: the visor proposes the week two weeks back, and templates
("Semana A", "Semana B") let a person alternate menus. What is copied is always still to cook
(`prepared` false), keeps its slot (a dish for lunch stays at lunch) and never replaces a meal
already planned unless the request says `replace`: without it, a clash is a 409 and nothing
changes. Meals of the destination in slots the origin leaves empty are kept.
"""

import datetime as dt
from typing import Annotated, Self

import asyncpg
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator

from ..auth.deps import CurrentUser
from .common import RowId, fetch_id, not_found
from .deps import ConnectionDep
from .meals import Slot

router = APIRouter(tags=["meals"])

#: A day of the week: 0 Monday … 6 Sunday.
Weekday = Annotated[int, Field(ge=0, le=6)]

#: The days to copy; at least one.
Days = Annotated[list[Weekday], Field(min_length=1, max_length=7)]

SLOT_ORDER = "ARRAY['breakfast', 'lunch', 'snack', 'dinner']"


def _monday(week: dt.date) -> dt.date:
    if week.weekday() != 0:
        raise ValueError("A week is named by its Monday.")
    return week


def template_name(value: str) -> str:
    """A template's name with single spaces; a blank one is refused."""
    value = " ".join(value.split())
    if not value:
        raise ValueError("A template needs a name.")
    return value


class MenuCopy(BaseModel):
    #: The Monday of the week to copy from.
    from_week: dt.date
    #: The Monday of the week to copy into.
    to_week: dt.date
    days: Days
    #: Replace the meals already planned where the copy lands. Without it, a clash is a 409.
    replace: bool = False

    _weeks_are_mondays = field_validator("from_week", "to_week")(_monday)

    @model_validator(mode="after")
    def _two_weeks(self) -> Self:
        if self.from_week == self.to_week:
            raise ValueError("A week cannot be copied into itself.")
        return self


class CopyResult(BaseModel):
    #: Meals written in the destination.
    copied: int


class TemplateMeal(BaseModel):
    weekday: Weekday
    slot: Slot
    recipe_id: int | None
    recipe_name: str | None
    title: str
    servings: float
    note: str


class MenuTemplate(BaseModel):
    id: int
    name: str
    #: By day of the week, then in the order of the day.
    meals: list[TemplateMeal]


class MenuTemplateInput(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    #: The Monday of the week whose menu becomes the template.
    week: dt.date

    _week_is_monday = field_validator("week")(_monday)
    _clean_name = field_validator("name")(template_name)


class TemplateApply(BaseModel):
    #: The Monday of the week to apply it to.
    week: dt.date
    days: Days = Field(default_factory=lambda: list(range(7)))
    #: Replace the meals already planned where the template lands. Without it, a clash is a 409.
    replace: bool = False

    _week_is_monday = field_validator("week")(_monday)


async def _write_week(
    conn: asyncpg.Connection, user_id: int, week: dt.date, rows: list[asyncpg.Record], replace: bool
) -> int:
    """Plan `rows` (weekday, slot, recipe_id, title, servings, note) in the week of `week`."""
    days = [week + dt.timedelta(days=row["weekday"]) for row in rows]
    slots = [row["slot"] for row in rows]
    async with conn.transaction():
        clash = await conn.fetchval(
            """
            SELECT EXISTS (
                SELECT 1 FROM meals m
                JOIN unnest($2::date[], $3::text[]) AS target (day, slot)
                    ON m.day = target.day AND m.slot = target.slot
                WHERE m.user_id = $1
            )
            """,
            user_id,
            days,
            slots,
        )
        if clash and not replace:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "The menu already has meals there: confirm to replace."
            )
        await conn.executemany(
            """
            INSERT INTO meals (user_id, day, slot, recipe_id, title, servings, note, prepared)
            VALUES ($1, $2, $3, $4, $5, $6, $7, false)
            ON CONFLICT (user_id, day, slot) DO UPDATE
            SET recipe_id = EXCLUDED.recipe_id, title = EXCLUDED.title,
                servings = EXCLUDED.servings, note = EXCLUDED.note, prepared = false
            """,
            [
                (
                    user_id,
                    day,
                    row["slot"],
                    row["recipe_id"],
                    row["title"],
                    row["servings"],
                    row["note"],
                )
                for day, row in zip(days, rows, strict=True)
            ],
        )
    return len(rows)


@router.post("/meals/copy")
async def copy_meals(copy: MenuCopy, user: CurrentUser, conn: ConnectionDep) -> CopyResult:
    """Copy the meals of the chosen days of one week into the same days of another, unprepared."""
    rows = await conn.fetch(
        """
        SELECT (day - $2)::int AS weekday, slot, recipe_id, title, servings, note
        FROM meals
        WHERE user_id = $1 AND day >= $2 AND day < $2 + 7 AND (day - $2) = ANY($3::int[])
        """,
        user.id,
        copy.from_week,
        copy.days,
    )
    return CopyResult(copied=await _write_week(conn, user.id, copy.to_week, rows, copy.replace))


# Templates -----------------------------------------------------------------------------------


async def templates_for(
    conn: asyncpg.Connection, user_id: int, template_id: int | None = None
) -> list[MenuTemplate]:
    """The user's templates by name, or only `template_id` when given."""
    templates = await conn.fetch(
        """
        SELECT id, name FROM menu_templates
        WHERE user_id = $1 AND ($2::bigint IS NULL OR id = $2)
        ORDER BY lower(name), id
        """,
        user_id,
        template_id,
    )
    meals = await conn.fetch(
        f"""
        SELECT tm.template_id, tm.weekday, tm.slot, tm.recipe_id, r.name AS recipe_name,
               tm.title, tm.servings, tm.note
        FROM menu_template_meals tm
        JOIN menu_templates t ON t.id = tm.template_id
        LEFT JOIN recipes r ON r.id = tm.recipe_id
        WHERE t.user_id = $1 AND ($2::bigint IS NULL OR t.id = $2)
        ORDER BY tm.weekday, array_position({SLOT_ORDER}, tm.slot)
        """,  # noqa: S608 -- a constant of this module, not input
        user_id,
        template_id,
    )
    by_template: dict[int, list[TemplateMeal]] = {}
    for row in meals:
        fields = dict(row)
        by_template.setdefault(fields.pop("template_id"), []).append(TemplateMeal(**fields))
    return [
        MenuTemplate(id=row["id"], name=row["name"], meals=by_template.get(row["id"], []))
        for row in templates
    ]


@router.get("/menu-templates")
async def list_menu_templates(user: CurrentUser, conn: ConnectionDep) -> list[MenuTemplate]:
    return await templates_for(conn, user.id)


@router.post("/menu-templates", status_code=status.HTTP_201_CREATED)
async def create_menu_template(
    template: MenuTemplateInput, user: CurrentUser, conn: ConnectionDep
) -> MenuTemplate:
    """Save the menu of a week as a template. A week with nothing planned is refused (422)."""
    async with conn.transaction():
        try:
            template_id = await fetch_id(
                conn,
                "INSERT INTO menu_templates (user_id, name) VALUES ($1, $2) RETURNING id",
                user.id,
                template.name,
            )
        except asyncpg.UniqueViolationError:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "There is already a template with that name."
            ) from None
        saved = await conn.fetchval(
            """
            WITH saved AS (
                INSERT INTO menu_template_meals
                    (template_id, weekday, slot, recipe_id, title, servings, note)
                SELECT $1, day - $3, slot, recipe_id, title, servings, note
                FROM meals WHERE user_id = $2 AND day >= $3 AND day < $3 + 7
                RETURNING 1
            )
            SELECT count(*) FROM saved
            """,
            template_id,
            user.id,
            template.week,
        )
        if not saved:
            # Raised inside the transaction: the template is not kept either.
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "The week has no meals to save."
            )
    [created] = await templates_for(conn, user.id, template_id)
    return created


@router.post("/menu-templates/{template_id}/apply")
async def apply_menu_template(
    template_id: RowId, apply: TemplateApply, user: CurrentUser, conn: ConnectionDep
) -> CopyResult:
    """Plan the template's meals of the chosen days in a week, unprepared."""
    owned = await conn.fetchval(
        "SELECT id FROM menu_templates WHERE id = $1 AND user_id = $2", template_id, user.id
    )
    if owned is None:
        raise not_found("Menu template")
    rows = await conn.fetch(
        """
        SELECT weekday, slot, recipe_id, title, servings, note
        FROM menu_template_meals WHERE template_id = $1 AND weekday = ANY($2::int[])
        """,
        template_id,
        apply.days,
    )
    return CopyResult(copied=await _write_week(conn, user.id, apply.week, rows, apply.replace))


@router.delete("/menu-templates/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_menu_template(template_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a template. The weeks it was applied to keep their meals."""
    deleted = await conn.fetchval(
        "DELETE FROM menu_templates WHERE id = $1 AND user_id = $2 RETURNING id",
        template_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Menu template")
