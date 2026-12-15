"""Meals: recipes, the menu, the pantry and the shopping list of a week."""

import datetime as dt
from decimal import Decimal
from typing import Annotated, Literal, Self

import asyncpg
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from ..auth.deps import CurrentUser
from ..emoji import MAX_LENGTH as EMOJI_MAX_LENGTH
from ..emoji import is_one_emoji
from ..pantry import Use, UseStatus, pantry_use, restocked
from ..shopping import (
    Need,
    Section,
    Stock,
    bought_last,
    group_by_section,
    item_key,
    name_key,
    shopping_list,
)
from .common import RowId, fetch_id, fetch_one, not_found
from .deps import ConnectionDep
from .profile import ensure_profile
from .sections import ShoppingSection, assignments_for, section_of, sections_for

router = APIRouter(tags=["meals"])

Slot = Literal["breakfast", "lunch", "dinner", "snack"]

# Recipes -------------------------------------------------------------------------------------


class Ingredient(BaseModel):
    #: Trimmed before it is checked: a blank name is refused, never stored.
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    #: Amount for one serving; omit for "to taste".
    quantity: float | None = Field(default=None, gt=0, le=100_000)
    unit: str = Field(default="", max_length=20)


class RecipeInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    #: The drawing shown next to the name: exactly one emoji, or empty for none saved (the visor
    #: then picks one from the name).
    emoji: str = Field(default="", max_length=EMOJI_MAX_LENGTH)
    meal_types: list[Slot] = Field(default_factory=list, max_length=4)
    minutes: int | None = Field(default=None, gt=0, le=1440)
    #: One step per line.
    steps: str = Field(default="", max_length=8000)
    notes: str = Field(default="", max_length=4000)
    ingredients: list[Ingredient] = Field(default_factory=list, max_length=60)
    #: How to stretch it when it falls short, with what is usually at home: what to add for one
    #: more serving. Never on the shopping list and never taken from the pantry.
    stretch: list[Ingredient] = Field(default_factory=list, max_length=20)

    @field_validator("emoji")
    @classmethod
    def _one_emoji(cls, value: str) -> str:
        if value and not is_one_emoji(value):
            raise ValueError("A recipe's emoji is exactly one emoji, or empty.")
        return value


def _stretch_json(recipe: RecipeInput) -> list[dict[str, object]]:
    return [
        {"name": i.name, "quantity": i.quantity, "unit": i.unit.strip()} for i in recipe.stretch
    ]


class Recipe(RecipeInput):
    id: int


async def list_recipes_for(conn: asyncpg.Connection, user_id: int) -> list[Recipe]:
    rows = await conn.fetch(
        """
        SELECT id, name, emoji, meal_types, minutes, steps, notes, stretch
        FROM recipes
        WHERE user_id = $1 AND archived_at IS NULL
        ORDER BY lower(name), id
        """,
        user_id,
    )
    ingredients = await conn.fetch(
        """
        SELECT i.recipe_id, i.name, i.quantity, i.unit
        FROM recipe_ingredients i
        JOIN recipes r ON r.id = i.recipe_id
        WHERE r.user_id = $1 AND r.archived_at IS NULL
        ORDER BY i.position, i.id
        """,
        user_id,
    )
    by_recipe: dict[int, list[Ingredient]] = {}
    for row in ingredients:
        fields = dict(row)
        by_recipe.setdefault(fields.pop("recipe_id"), []).append(Ingredient(**fields))
    return [Recipe(**dict(row), ingredients=by_recipe.get(row["id"], [])) for row in rows]


async def _replace_ingredients(
    conn: asyncpg.Connection, recipe_id: int, ingredients: list[Ingredient]
) -> None:
    await conn.execute("DELETE FROM recipe_ingredients WHERE recipe_id = $1", recipe_id)
    await conn.executemany(
        """
        INSERT INTO recipe_ingredients (recipe_id, position, name, quantity, unit)
        VALUES ($1, $2, $3, $4, $5)
        """,
        [
            (recipe_id, position, i.name.strip(), i.quantity, i.unit.strip())
            for position, i in enumerate(ingredients)
        ],
    )


@router.get("/recipes")
async def list_recipes(user: CurrentUser, conn: ConnectionDep) -> list[Recipe]:
    return await list_recipes_for(conn, user.id)


@router.post("/recipes", status_code=status.HTTP_201_CREATED)
async def create_recipe(recipe: RecipeInput, user: CurrentUser, conn: ConnectionDep) -> Recipe:
    async with conn.transaction():
        recipe_id = await fetch_id(
            conn,
            """
            INSERT INTO recipes (user_id, name, meal_types, minutes, steps, notes, stretch, emoji)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING id
            """,
            user.id,
            recipe.name.strip(),
            recipe.meal_types,
            recipe.minutes,
            recipe.steps,
            recipe.notes,
            _stretch_json(recipe),
            recipe.emoji,
        )
        await _replace_ingredients(conn, recipe_id, recipe.ingredients)
    return Recipe(id=recipe_id, **recipe.model_dump())


@router.put("/recipes/{recipe_id}")
async def update_recipe(
    recipe_id: RowId, recipe: RecipeInput, user: CurrentUser, conn: ConnectionDep
) -> Recipe:
    """Replace a recipe and its ingredients."""
    async with conn.transaction():
        updated = await conn.fetchval(
            """
            UPDATE recipes
            SET name = $3, meal_types = $4, minutes = $5, steps = $6, notes = $7, stretch = $8,
                emoji = $9
            WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
            RETURNING id
            """,
            recipe_id,
            user.id,
            recipe.name.strip(),
            recipe.meal_types,
            recipe.minutes,
            recipe.steps,
            recipe.notes,
            _stretch_json(recipe),
            recipe.emoji,
        )
        if updated is None:
            raise not_found("Recipe")
        await _replace_ingredients(conn, recipe_id, recipe.ingredients)
    return Recipe(id=recipe_id, **recipe.model_dump())


@router.delete("/recipes/{recipe_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_recipe(recipe_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a recipe. Meals planned with it, and in templates, keep its name as free text."""
    async with conn.transaction():
        name = await conn.fetchval(
            "DELETE FROM recipes WHERE id = $1 AND user_id = $2 RETURNING name", recipe_id, user.id
        )
        if name is None:
            raise not_found("Recipe")
        # ON DELETE SET NULL already cleared recipe_id: name the meals that have no text of their own.
        await conn.execute(
            "UPDATE meals SET title = $2 WHERE user_id = $1 AND recipe_id IS NULL AND title = ''",
            user.id,
            name,
        )
        await conn.execute(
            """
            UPDATE menu_template_meals tm SET title = $2
            FROM menu_templates t
            WHERE t.id = tm.template_id AND t.user_id = $1 AND tm.recipe_id IS NULL
                AND tm.title = ''
            """,
            user.id,
            name,
        )


# Menu ----------------------------------------------------------------------------------------


class MealInput(BaseModel):
    #: A recipe of the user's, or free text in `title` ("Fuera", "Sobras"). At least one.
    recipe_id: int | None = None
    title: str = Field(default="", max_length=160)
    #: Servings of the recipe. For one person, the profile's `portion_factor`.
    servings: float = Field(default=1, gt=0, le=50)
    note: str = Field(default="", max_length=1000)
    #: Already cooked: it adds nothing to the shopping list.
    prepared: bool = False

    @model_validator(mode="after")
    def _has_content(self) -> Self:
        if self.recipe_id is None and not self.title.strip():
            raise ValueError("A meal needs a recipe or a title.")
        return self


class Meal(MealInput):
    id: int
    day: dt.date
    slot: Slot
    recipe_name: str | None


async def meals_between(
    conn: asyncpg.Connection, user_id: int, start: dt.date, end: dt.date
) -> list[Meal]:
    rows = await conn.fetch(
        """
        SELECT m.id, m.day, m.slot, m.recipe_id, r.name AS recipe_name, m.title, m.servings,
               m.note, m.prepared
        FROM meals m
        LEFT JOIN recipes r ON r.id = m.recipe_id
        WHERE m.user_id = $1 AND m.day BETWEEN $2 AND $3
        ORDER BY m.day, array_position(ARRAY['breakfast', 'lunch', 'snack', 'dinner'], m.slot)
        """,
        user_id,
        start,
        end,
    )
    return [Meal(**dict(row)) for row in rows]


@router.get("/meals")
async def list_meals(
    user: CurrentUser,
    conn: ConnectionDep,
    start: Annotated[dt.date, Query(description="First day, inclusive.")],
    end: Annotated[dt.date, Query(description="Last day, inclusive.")],
) -> list[Meal]:
    return await meals_between(conn, user.id, start, end)


@router.put("/meals/{day}/{slot}")
async def save_meal(
    day: dt.date, slot: Slot, meal: MealInput, user: CurrentUser, conn: ConnectionDep
) -> Meal:
    """Plan (or replace) the meal of a day and slot."""
    recipe_name: str | None = None
    if meal.recipe_id is not None:
        recipe_name = await conn.fetchval(
            "SELECT name FROM recipes WHERE id = $1 AND user_id = $2", meal.recipe_id, user.id
        )
        if recipe_name is None:
            raise not_found("Recipe")
    meal_id = await fetch_id(
        conn,
        """
        INSERT INTO meals (user_id, day, slot, recipe_id, title, servings, note, prepared)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (user_id, day, slot) DO UPDATE
        SET recipe_id = EXCLUDED.recipe_id, title = EXCLUDED.title, servings = EXCLUDED.servings,
            note = EXCLUDED.note, prepared = EXCLUDED.prepared
        RETURNING id
        """,
        user.id,
        day,
        slot,
        meal.recipe_id,
        meal.title.strip(),
        meal.servings,
        meal.note,
        meal.prepared,
    )
    return Meal(id=meal_id, day=day, slot=slot, recipe_name=recipe_name, **meal.model_dump())


@router.delete("/meals/{day}/{slot}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_meal(day: dt.date, slot: Slot, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM meals WHERE user_id = $1 AND day = $2 AND slot = $3 RETURNING id",
        user.id,
        day,
        slot,
    )
    if deleted is None:
        raise not_found("Meal")


# Pantry --------------------------------------------------------------------------------------


#: The most a pantry item can hold, in its unit.
PANTRY_MAX = 1_000_000


class PantryItemInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    #: Omit for "there is some": it covers whatever the menu needs.
    quantity: float | None = Field(default=None, ge=0, le=1_000_000)
    unit: str = Field(default="", max_length=20)
    note: str = Field(default="", max_length=500)


class PantryItem(PantryItemInput):
    id: int
    updated_at: dt.datetime
    #: The section of the supermarket its name is filed under, as in the shopping list; null
    #: when none. Read only: it is filed with `PUT /api/shopping-sections/assignments`.
    section_id: int | None


async def _pantry_item(conn: asyncpg.Connection, user_id: int, row: asyncpg.Record) -> PantryItem:
    return PantryItem(**dict(row), section_id=await section_of(conn, user_id, row["name"]))


def _duplicate_item() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "The pantry already has that item and unit.")


@router.get("/pantry")
async def list_pantry(user: CurrentUser, conn: ConnectionDep) -> list[PantryItem]:
    rows = await conn.fetch(
        """
        SELECT id, name, quantity, unit, note, updated_at FROM pantry_items
        WHERE user_id = $1 ORDER BY lower(name), unit
        """,
        user.id,
    )
    assigned = await assignments_for(conn, user.id)
    return [PantryItem(**dict(row), section_id=assigned.get(name_key(row["name"]))) for row in rows]


@router.post("/pantry", status_code=status.HTTP_201_CREATED)
async def create_pantry_item(
    item: PantryItemInput, user: CurrentUser, conn: ConnectionDep
) -> PantryItem:
    try:
        row = await fetch_one(
            conn,
            """
            INSERT INTO pantry_items (user_id, name, quantity, unit, note)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, name, quantity, unit, note, updated_at
            """,
            user.id,
            item.name.strip(),
            item.quantity,
            item.unit.strip(),
            item.note,
        )
    except asyncpg.UniqueViolationError:
        raise _duplicate_item() from None
    return await _pantry_item(conn, user.id, row)


# The living pantry: what shopping adds, what cooking takes, and the review. Each route here is
# the person's confirmation: ticking a line or marking a meal prepared never calls one by itself.


class PantryRestock(BaseModel):
    """Something bought, added to the pantry in its own unit."""

    name: str = Field(min_length=1, max_length=120)
    unit: str = Field(default="", max_length=20)
    #: What was bought; null when no amount was given (then it is written as "there is some").
    quantity: float | None = Field(default=None, gt=0, le=1_000_000)


@router.post("/pantry/restock")
async def restock_pantry(item: PantryRestock, user: CurrentUser, conn: ConnectionDep) -> PantryItem:
    """Add what was bought to the item with the same name and unit, or write it down.

    Never converts a unit, and never gives an amount to an item that had none.
    """
    async with conn.transaction():
        rows = await conn.fetch(
            """
            SELECT id, name, unit, quantity FROM pantry_items WHERE user_id = $1
            ORDER BY id FOR UPDATE
            """,
            user.id,
        )
        key = item_key(item.name, item.unit)
        # The oldest of the items that share a key ("l" and "L"), as cooking takes from.
        current = next((row for row in rows if item_key(row["name"], row["unit"]) == key), None)
        bought = None if item.quantity is None else Decimal(str(item.quantity))
        if current is None:
            # Locked rows do not stop another request inserting the same item meanwhile.
            try:
                row = await fetch_one(
                    conn,
                    """
                    INSERT INTO pantry_items (user_id, name, quantity, unit)
                    VALUES ($1, $2, $3, $4)
                    RETURNING id, name, quantity, unit, note, updated_at
                    """,
                    user.id,
                    item.name.strip(),
                    bought,
                    item.unit.strip(),
                )
            except asyncpg.UniqueViolationError:
                raise _duplicate_item() from None
        else:
            quantity = restocked(current["quantity"], bought)
            if quantity is not None and quantity > PANTRY_MAX:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT, "The pantry cannot hold that much."
                )
            row = await fetch_one(
                conn,
                """
                UPDATE pantry_items SET quantity = $3, updated_at = now()
                WHERE id = $1 AND user_id = $2
                RETURNING id, name, quantity, unit, note, updated_at
                """,
                current["id"],
                user.id,
                quantity,
            )
    return await _pantry_item(conn, user.id, row)


class PantryUseLine(BaseModel):
    name: str
    unit: str
    #: What the meals take; null when the recipe gives no amount ("to taste").
    quantity: float | None
    #: What the pantry has in the same unit; null when it has none or no amount.
    in_pantry: float | None
    #: What is left after taking it; null unless `status` is `used`.
    left: float | None
    #: `used`: taken. Untouched: `missing` (not in the pantry), `other_unit` (there, in another
    #: unit: never converted), `to_taste` (no amount to take), `unmeasured` (there without an
    #: amount: none is invented).
    status: UseStatus
    recipes: list[str]


class PantryUse(BaseModel):
    #: What the pantry gives first, then the rest.
    uses: list[PantryUseLine]


class PantryUseInput(BaseModel):
    meal_ids: list[RowId] = Field(min_length=1, max_length=28)


async def _pantry_stock(
    conn: asyncpg.Connection, user_id: int, *, lock: bool
) -> list[asyncpg.Record]:
    """The user's pantry, oldest first: of two items that share a key, the first is the one used."""
    if lock:
        return await conn.fetch(
            """
            SELECT id, name, unit, quantity FROM pantry_items WHERE user_id = $1
            ORDER BY id FOR UPDATE
            """,
            user_id,
        )
    return await conn.fetch(
        "SELECT id, name, unit, quantity FROM pantry_items WHERE user_id = $1 ORDER BY id",
        user_id,
    )


async def _pantry_use(
    conn: asyncpg.Connection, user_id: int, meal_ids: list[int], stock: list[asyncpg.Record]
) -> list[Use]:
    """What cooking the meals takes from `stock`. 404 if a meal is not the user's."""
    meal_ids = list(set(meal_ids))
    found = await conn.fetchval(
        "SELECT count(*) FROM meals WHERE user_id = $1 AND id = ANY($2::bigint[])",
        user_id,
        meal_ids,
    )
    if found != len(meal_ids):
        raise not_found("Meal")
    needs = await conn.fetch(
        """
        SELECT i.name, i.unit, i.quantity * m.servings AS quantity, r.name AS recipe
        FROM meals m
        JOIN recipes r ON r.id = m.recipe_id
        JOIN recipe_ingredients i ON i.recipe_id = r.id
        WHERE m.user_id = $1 AND m.id = ANY($2::bigint[])
        ORDER BY m.day, i.position
        """,
        user_id,
        meal_ids,
    )
    return pantry_use(
        [Need(**dict(row)) for row in needs],
        [Stock(row["name"], row["unit"], row["quantity"]) for row in stock],
    )


def _as_answer(uses: list[Use]) -> PantryUse:
    return PantryUse(
        uses=[
            PantryUseLine(
                name=use.name,
                unit=use.unit,
                quantity=None if use.quantity is None else float(use.quantity),
                in_pantry=None if use.in_pantry is None else float(use.in_pantry),
                left=None if use.left is None else float(use.left),
                status=use.status,
                recipes=use.recipes,
            )
            for use in uses
        ]
    )


@router.get("/pantry/use")
async def preview_pantry_use(
    user: CurrentUser,
    conn: ConnectionDep,
    meal_id: Annotated[list[RowId], Query(min_length=1, max_length=28)],
) -> PantryUse:
    """What cooking these meals would take from the pantry. Changes nothing: it is the offer."""
    stock = await _pantry_stock(conn, user.id, lock=False)
    return _as_answer(await _pantry_use(conn, user.id, meal_id, stock))


@router.post("/pantry/use")
async def use_pantry(body: PantryUseInput, user: CurrentUser, conn: ConnectionDep) -> PantryUse:
    """Take what these cooked meals used from the pantry: only the same thing in the same unit,
    never below zero. The rest is listed and left as it was."""
    async with conn.transaction():
        stock = await _pantry_stock(conn, user.id, lock=True)
        ids: dict[str, int] = {}
        for row in stock:
            ids.setdefault(item_key(row["name"], row["unit"]), row["id"])
        uses = await _pantry_use(conn, user.id, body.meal_ids, stock)
        await conn.executemany(
            """
            UPDATE pantry_items SET quantity = $3, updated_at = now()
            WHERE id = $1 AND user_id = $2
            """,
            [(ids[use.key], user.id, use.left) for use in uses if use.status == "used"],
        )
    return _as_answer(uses)


class PantryReview(BaseModel):
    #: When the pantry was last gone over; null if never.
    reviewed_at: dt.datetime | None


class PantryReviewItem(BaseModel):
    id: RowId
    #: Null for "there is some". Required: an amount is never dropped because it was left out.
    quantity: float | None = Field(ge=0, le=PANTRY_MAX)


class PantryReviewInput(BaseModel):
    #: The amounts as they are now.
    items: list[PantryReviewItem] = Field(default_factory=list, max_length=1000)
    #: What has run out and goes.
    removed: list[RowId] = Field(default_factory=list, max_length=1000)


@router.get("/pantry/review")
async def get_pantry_review(user: CurrentUser, conn: ConnectionDep) -> PantryReview:
    return PantryReview(
        reviewed_at=await conn.fetchval(
            "SELECT pantry_reviewed_at FROM profiles WHERE user_id = $1", user.id
        )
    )


@router.put("/pantry/review")
async def save_pantry_review(
    review: PantryReviewInput, user: CurrentUser, conn: ConnectionDep
) -> PantryReview:
    """Save a review of the pantry, all or nothing, and remember when it was done."""
    await ensure_profile(conn, user.id)
    async with conn.transaction():
        ids = [item.id for item in review.items] + review.removed
        found = await conn.fetchval(
            "SELECT count(*) FROM pantry_items WHERE user_id = $1 AND id = ANY($2::bigint[])",
            user.id,
            ids,
        )
        if found != len(set(ids)):
            raise not_found("Pantry item")
        await conn.executemany(
            """
            UPDATE pantry_items SET quantity = $3, updated_at = now()
            WHERE id = $1 AND user_id = $2 AND quantity IS DISTINCT FROM $3
            """,
            [(item.id, user.id, item.quantity) for item in review.items],
        )
        await conn.execute(
            "DELETE FROM pantry_items WHERE user_id = $1 AND id = ANY($2::bigint[])",
            user.id,
            review.removed,
        )
        reviewed_at = await conn.fetchval(
            "UPDATE profiles SET pantry_reviewed_at = now() WHERE user_id = $1"
            " RETURNING pantry_reviewed_at",
            user.id,
        )
    return PantryReview(reviewed_at=reviewed_at)


@router.put("/pantry/{item_id}")
async def update_pantry_item(
    item_id: RowId, item: PantryItemInput, user: CurrentUser, conn: ConnectionDep
) -> PantryItem:
    try:
        row = await conn.fetchrow(
            """
            UPDATE pantry_items
            SET name = $3, quantity = $4, unit = $5, note = $6, updated_at = now()
            WHERE id = $1 AND user_id = $2
            RETURNING id, name, quantity, unit, note, updated_at
            """,
            item_id,
            user.id,
            item.name.strip(),
            item.quantity,
            item.unit.strip(),
            item.note,
        )
    except asyncpg.UniqueViolationError:
        raise _duplicate_item() from None
    if row is None:
        raise not_found("Pantry item")
    return await _pantry_item(conn, user.id, row)


@router.delete("/pantry/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pantry_item(item_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM pantry_items WHERE id = $1 AND user_id = $2 RETURNING id", item_id, user.id
    )
    if deleted is None:
        raise not_found("Pantry item")


# Shopping list -------------------------------------------------------------------------------


class ShoppingLine(BaseModel):
    #: Identifies the line when ticking it: ingredient and unit.
    key: str
    name: str
    unit: str
    #: Total the week's menu needs; null when no recipe gives an amount.
    needed: float | None
    #: What the pantry has in the same unit.
    in_pantry: float | None
    to_buy: float | None
    #: The pantry already has all of it.
    covered: bool
    recipes: list[str]
    checked: bool
    #: The section of the supermarket its name is filed under; null when none.
    section_id: int | None


class ShoppingExtra(BaseModel):
    id: int
    name: str
    checked: bool
    #: The section of the supermarket its name is filed under; null when none.
    section_id: int | None


class ShoppingGroup(BaseModel):
    #: Null for the things that have no section yet.
    section_id: int | None
    #: The section's name, or "Sin sección".
    name: str
    #: What is still to buy first, then what is bought; each in the list's order.
    lines: list[ShoppingLine]
    #: The things added by hand that are filed under this section, bought last. Those with no
    #: section are only in `extras`.
    extras: list[ShoppingExtra]


class ShoppingList(BaseModel):
    week_start: dt.date
    #: Every line, the covered ones too, in the order the list has always had.
    lines: list[ShoppingLine]
    extras: list[ShoppingExtra]
    #: The account's sections, in the order of its route.
    sections: list[ShoppingSection]
    #: What to buy (the lines the pantry does not cover, and the extras filed under a section) by
    #: section, in the order of the route, with the lines that have no section last. Within a
    #: section, what is bought goes last. Sections with nothing are left out.
    groups: list[ShoppingGroup]


class ShoppingCheck(BaseModel):
    key: str = Field(min_length=1, max_length=200)
    checked: bool


class ShoppingExtraInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    checked: bool = False


def _check_monday(week: dt.date) -> None:
    if week.weekday() != 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A week is named by its Monday.")


@router.get("/shopping/{week}")
async def get_shopping_list(week: dt.date, user: CurrentUser, conn: ConnectionDep) -> ShoppingList:
    """What to buy for the week starting on Monday `week`: the menu minus the pantry, plus extras."""
    _check_monday(week)
    needs = await conn.fetch(
        """
        SELECT i.name, i.unit, i.quantity * m.servings AS quantity, r.name AS recipe
        FROM meals m
        JOIN recipes r ON r.id = m.recipe_id
        JOIN recipe_ingredients i ON i.recipe_id = r.id
        WHERE m.user_id = $1 AND m.day >= $2 AND m.day < $2 + 7 AND NOT m.prepared
        ORDER BY m.day, i.position
        """,
        user.id,
        week,
    )
    stock = await conn.fetch(
        "SELECT name, unit, quantity FROM pantry_items WHERE user_id = $1", user.id
    )
    checked = {
        row["item_key"]
        for row in await conn.fetch(
            "SELECT item_key FROM shopping_checks WHERE user_id = $1 AND week_start = $2",
            user.id,
            week,
        )
    }
    extras = await conn.fetch(
        """
        SELECT id, name, checked FROM shopping_extras
        WHERE user_id = $1 AND week_start = $2 ORDER BY id
        """,
        user.id,
        week,
    )
    lines = shopping_list(
        (Need(**dict(row)) for row in needs), (Stock(**dict(row)) for row in stock)
    )
    sections = await sections_for(conn, user.id)
    route = [Section(section.id, section.name) for section in sections]
    known = {section.id for section in sections}
    assigned = {
        key: section_id
        for key, section_id in (await assignments_for(conn, user.id)).items()
        if section_id in known
    }
    shopping_lines = [
        ShoppingLine(
            key=line.key,
            name=line.name,
            unit=line.unit,
            needed=None if line.needed is None else float(line.needed),
            in_pantry=None if line.in_pantry is None else float(line.in_pantry),
            to_buy=None if line.to_buy is None else float(line.to_buy),
            covered=line.covered,
            recipes=line.recipes,
            checked=line.key in checked,
            section_id=assigned.get(name_key(line.name)),
        )
        for line in lines
    ]
    shopping_extras = [
        ShoppingExtra(**dict(row), section_id=assigned.get(name_key(row["name"]))) for row in extras
    ]
    filed_extras = [extra for extra in shopping_extras if extra.section_id is not None]
    line_groups = {
        None if section is None else section.id: group
        for section, group in group_by_section(
            [line for line in shopping_lines if not line.covered],
            lambda line: line.name,
            route,
            assigned,
        )
    }
    extra_groups = {
        None if section is None else section.id: group
        for section, group in group_by_section(
            filed_extras, lambda extra: extra.name, route, assigned
        )
    }
    groups = [
        ShoppingGroup(
            section_id=section.id,
            name=section.name,
            lines=bought_last(line_groups.get(section.id, []), lambda line: line.checked),
            extras=bought_last(extra_groups.get(section.id, []), lambda extra: extra.checked),
        )
        for section in sections
        if section.id in line_groups or section.id in extra_groups
    ]
    if None in line_groups:
        groups.append(
            ShoppingGroup(
                section_id=None,
                name="Sin sección",
                lines=bought_last(line_groups[None], lambda line: line.checked),
                extras=[],
            )
        )
    return ShoppingList(
        week_start=week,
        lines=shopping_lines,
        extras=shopping_extras,
        sections=sections,
        groups=groups,
    )


@router.put("/shopping/{week}/checks", status_code=status.HTTP_204_NO_CONTENT)
async def check_shopping_line(
    week: dt.date, check: ShoppingCheck, user: CurrentUser, conn: ConnectionDep
) -> None:
    """Tick or untick a computed line. The tick survives changes to the menu."""
    _check_monday(week)
    if check.checked:
        await conn.execute(
            """
            INSERT INTO shopping_checks (user_id, week_start, item_key) VALUES ($1, $2, $3)
            ON CONFLICT DO NOTHING
            """,
            user.id,
            week,
            check.key,
        )
    else:
        await conn.execute(
            "DELETE FROM shopping_checks WHERE user_id = $1 AND week_start = $2 AND item_key = $3",
            user.id,
            week,
            check.key,
        )


@router.post("/shopping/{week}/extras", status_code=status.HTTP_201_CREATED)
async def add_shopping_extra(
    week: dt.date, extra: ShoppingExtraInput, user: CurrentUser, conn: ConnectionDep
) -> ShoppingExtra:
    """Add a line of your own to the week's list."""
    _check_monday(week)
    row = await fetch_one(
        conn,
        """
        INSERT INTO shopping_extras (user_id, week_start, name, checked) VALUES ($1, $2, $3, $4)
        RETURNING id, name, checked
        """,
        user.id,
        week,
        extra.name.strip(),
        extra.checked,
    )
    return ShoppingExtra(**dict(row), section_id=await section_of(conn, user.id, row["name"]))


@router.put("/shopping/extras/{extra_id}")
async def update_shopping_extra(
    extra_id: RowId, extra: ShoppingExtraInput, user: CurrentUser, conn: ConnectionDep
) -> ShoppingExtra:
    row = await conn.fetchrow(
        """
        UPDATE shopping_extras SET name = $3, checked = $4 WHERE id = $1 AND user_id = $2
        RETURNING id, name, checked
        """,
        extra_id,
        user.id,
        extra.name.strip(),
        extra.checked,
    )
    if row is None:
        raise not_found("Shopping line")
    return ShoppingExtra(**dict(row), section_id=await section_of(conn, user.id, row["name"]))


@router.delete("/shopping/extras/{extra_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_shopping_extra(extra_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM shopping_extras WHERE id = $1 AND user_id = $2 RETURNING id",
        extra_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Shopping line")
