"""A whole account as one JSON document: export it, import it into another account or instance.

The code holds no personal data, so this document is how a person's data moves: a backup, a
change of server, the demo data (`demo.py`) or a migration from another app. The format is the
`Backup` model below; inside it, workouts (each with the sets done in it), guidelines, meals,
transactions, fixed expenses and savings goals (and the meals of menu templates) point to their
routine, recipe, category or account by the `id` those carry in the same document (ids are
remapped on import).
"""

import datetime as dt
from typing import Annotated, Literal, Self

import asyncpg
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field, field_validator, model_validator

from ..auth.deps import CurrentUser
from ..exercises import exists as in_catalog
from ..habits import EVERY_DAY
from ..recurrence import Repeat
from ..shopping import name_key
from .agenda import EventInput, Weekdays, When
from .common import fetch_id, fetch_one, first_day
from .deps import ConnectionDep
from .finance import AccountInput, Category, TransactionInput, Valuation
from .flat import FlatItemInput
from .goals import SavingsGoalInput
from .guidelines import GuidelineInput
from .meals import MealInput, PantryItemInput, Recipe, Slot
from .menus import Weekday, template_name
from .notes import NoteInput
from .plan import FixedExpenseInput, PlannedIncomeInput
from .profile import ProfileInput, ensure_profile
from .training import Measurement, Routine, WorkoutInput, replace_sets

router = APIRouter(tags=["backup"])


class TaskRecord(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=4000)
    due_on: dt.date | None = None
    done_at: dt.datetime | None = None
    repeat: Repeat | None = None
    #: The day of the month a monthly or yearly task repeats on; default: its due date's.
    repeat_day: int | None = Field(default=None, ge=1, le=31)
    #: The position, in this document's `tasks`, of the completed task this one is the next of.
    follows: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def _repeat_has_a_date(self) -> Self:
        if self.repeat is None:
            self.repeat_day = None
        elif self.due_on is None:
            raise ValueError("A repeating task needs a due date.")
        elif self.repeat_day is None:
            self.repeat_day = self.due_on.day
        return self


class EventChangeRecord(BaseModel):
    """One occurrence of a repeating event, moved or cancelled."""

    #: The day it falls on in the series.
    occurs_on: dt.date
    cancelled: bool = False
    #: Where it was moved; none when cancelled.
    starts_on: dt.date | None = None
    ends_on: dt.date | None = None
    start_time: dt.time | None = None
    end_time: dt.time | None = None

    @model_validator(mode="after")
    def _moved_or_cancelled(self) -> Self:
        if self.cancelled:
            self.starts_on = self.ends_on = self.start_time = self.end_time = None
        elif self.starts_on is None:
            raise ValueError("A moved occurrence needs its new day.")
        else:
            # The same rules as an occurrence moved through the API.
            When(
                starts_on=self.starts_on,
                ends_on=self.ends_on,
                start_time=self.start_time,
                end_time=self.end_time,
            )
        return self


class EventRecord(EventInput):
    changes: list[EventChangeRecord] = Field(default_factory=list)

    @field_validator("changes")
    @classmethod
    def _one_change_per_day(cls, changes: list[EventChangeRecord]) -> list[EventChangeRecord]:
        if len({change.occurs_on for change in changes}) != len(changes):
            raise ValueError("An occurrence can only be changed once.")
        return changes


class HabitRecord(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    position: int = 0
    #: ISO weekdays it is due on; backups made before habits had them meant every day.
    weekdays: Weekdays = Field(default_factory=lambda: sorted(EVERY_DAY))
    archived: bool = False
    #: The days it was ticked.
    checks: list[dt.date] = Field(default_factory=list)


class MealRecord(MealInput):
    day: dt.date
    slot: Slot


class AccountRecord(AccountInput):
    #: How savings goals point to it in the same document; optional in older documents.
    id: int | None = None
    values: list[Valuation] = Field(default_factory=list)


class TemplateMealRecord(BaseModel):
    weekday: Weekday
    slot: Slot
    #: The `id` of a recipe in the same document, or free text in `title`.
    recipe_id: int | None = None
    title: str = Field(default="", max_length=160)
    servings: float = Field(default=1, gt=0, le=50)
    note: str = Field(default="", max_length=1000)


class MenuTemplateRecord(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    meals: list[TemplateMealRecord] = Field(default_factory=list)

    _clean_name = field_validator("name")(template_name)


class ShoppingCheckRecord(BaseModel):
    week_start: dt.date
    item_key: str


class ShoppingSectionRecord(BaseModel):
    #: Ties the assignments of the same document to it; not kept on import.
    id: int
    name: str = Field(min_length=1, max_length=60)
    position: int = Field(default=0, ge=0)

    @field_validator("name")
    @classmethod
    def _name_not_blank(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("A section needs a name.")
        return value


class ShoppingAssignmentRecord(BaseModel):
    #: A name as it is remembered (`shopping.name_key`).
    name: str = Field(min_length=1, max_length=200)
    #: The `id` of a section in the same document.
    section_id: int


class ShoppingExtraRecord(BaseModel):
    week_start: dt.date
    name: str = Field(min_length=1, max_length=160)
    checked: bool = False


class GuidelineRecord(GuidelineInput):
    #: Whether it is about routines, even if they are no longer in the document. Null (older
    #: documents): whether it names any.
    for_routines: bool | None = None


class Backup(BaseModel):
    format: Literal["enver"] = "enver"
    version: Literal[1] = 1
    exported_at: dt.datetime | None = None
    profile: ProfileInput | None = None
    tasks: list[TaskRecord] = Field(default_factory=list)
    events: list[EventRecord] = Field(default_factory=list)
    habits: list[HabitRecord] = Field(default_factory=list)
    routines: list[Routine] = Field(default_factory=list)
    workouts: list[WorkoutInput] = Field(default_factory=list)
    measurements: list[Measurement] = Field(default_factory=list)
    #: Their `routine_ids` are the `id` of routines in the same document.
    guidelines: list[GuidelineRecord] = Field(default_factory=list)
    recipes: list[Recipe] = Field(default_factory=list)
    meals: list[MealRecord] = Field(default_factory=list)
    menu_templates: list[MenuTemplateRecord] = Field(default_factory=list)
    pantry: list[PantryItemInput] = Field(default_factory=list)
    shopping_checks: list[ShoppingCheckRecord] = Field(default_factory=list)
    shopping_extras: list[ShoppingExtraRecord] = Field(default_factory=list)
    shopping_sections: list[ShoppingSectionRecord] = Field(default_factory=list)
    shopping_assignments: list[ShoppingAssignmentRecord] = Field(default_factory=list)
    #: Whether the account was already given the default sections: an account that deleted
    #: them all keeps them deleted after a restore. Null (older documents): given if the
    #: document brings sections.
    shopping_sections_given: bool | None = None
    #: When the pantry was last reviewed; null if never (or an older document).
    pantry_reviewed_at: dt.datetime | None = None
    accounts: list[AccountRecord] = Field(default_factory=list)
    categories: list[Category] = Field(default_factory=list)
    transactions: list[TransactionInput] = Field(default_factory=list)
    fixed_expenses: list[FixedExpenseInput] = Field(default_factory=list)
    planned_incomes: list[PlannedIncomeInput] = Field(default_factory=list)
    savings_goals: list[SavingsGoalInput] = Field(default_factory=list)
    notes: list[NoteInput] = Field(default_factory=list)
    flat_items: list[FlatItemInput] = Field(default_factory=list)

    @field_validator("tasks")
    @classmethod
    def _each_task_follows_an_earlier_one_once(cls, tasks: list[TaskRecord]) -> list[TaskRecord]:
        followed = [task.follows for task in tasks if task.follows is not None]
        if len(followed) != len(set(followed)):
            raise ValueError("Two tasks cannot be the next of the same one.")
        for position, task in enumerate(tasks):
            if task.follows is not None and task.follows >= position:
                raise ValueError("A task can only follow one that comes before it.")
        return tasks


def _event_records(
    events: list[asyncpg.Record], changes: list[asyncpg.Record]
) -> list[dict[str, object]]:
    """The events, each with its moved and cancelled occurrences, without ids."""
    by_event: dict[int, list[dict[str, object]]] = {}
    for change in changes:
        by_event.setdefault(change["event_id"], []).append(
            {key: value for key, value in dict(change).items() if key != "event_id"}
        )
    return [
        {
            **{key: value for key, value in dict(event).items() if key != "id"},
            "changes": by_event.get(event["id"], []),
        }
        for event in events
    ]


def _task_records(rows: list[asyncpg.Record]) -> list[dict[str, object]]:
    """The tasks as the document keeps them: the one a task follows by its position, not its id."""
    position = {row["id"]: index for index, row in enumerate(rows)}
    return [
        {
            **{key: value for key, value in dict(row).items() if key not in ("id", "previous_id")},
            "follows": position.get(row["previous_id"]),
        }
        for row in rows
    ]


class ImportResult(BaseModel):
    #: Rows written per section of the document.
    imported: dict[str, int]


# Export --------------------------------------------------------------------------------------


async def export_user(conn: asyncpg.Connection, user_id: int) -> Backup:
    """Everything the user has, read in one snapshot."""
    async with conn.transaction(isolation="repeatable_read", readonly=True):
        profile = await ensure_profile_readonly(conn, user_id)
        tasks = await conn.fetch(
            """
            SELECT id, previous_id, title, notes, due_on, done_at, repeat, repeat_day
            FROM tasks WHERE user_id = $1 ORDER BY id
            """,
            user_id,
        )
        events = await conn.fetch(
            """
            SELECT id, title, starts_on, ends_on, start_time, end_time, location, notes, repeat,
                   repeat_until
            FROM events WHERE user_id = $1 ORDER BY starts_on, id
            """,
            user_id,
        )
        event_changes = await conn.fetch(
            """
            SELECT x.event_id, x.occurs_on, x.cancelled, x.starts_on, x.ends_on, x.start_time,
                   x.end_time
            FROM event_exceptions x JOIN events e ON e.id = x.event_id
            WHERE e.user_id = $1 ORDER BY x.event_id, x.occurs_on
            """,
            user_id,
        )
        habits = await conn.fetch(
            """
            SELECT h.name, h.position, h.weekdays, h.archived_at IS NOT NULL AS archived,
                   COALESCE(array_agg(c.day ORDER BY c.day) FILTER (WHERE c.day IS NOT NULL), '{}')
                       AS checks
            FROM habits h
            LEFT JOIN habit_checks c ON c.habit_id = h.id
            WHERE h.user_id = $1
            GROUP BY h.id ORDER BY h.position, h.id
            """,
            user_id,
        )
        routines = await conn.fetch(
            """
            SELECT r.id, r.name, r.notes, r.weekdays, r.target_minutes, r.paused, r.pause_note,
                   r.position,
                   COALESCE(
                       jsonb_agg(jsonb_build_object(
                           'name', e.name, 'catalog_id', e.catalog_id, 'sets', e.sets,
                           'reps', e.reps, 'load', e.load, 'rest_seconds', e.rest_seconds,
                           'notes', e.notes
                       ) ORDER BY e.position, e.id) FILTER (WHERE e.id IS NOT NULL),
                       '[]'::jsonb
                   ) AS exercises
            FROM routines r
            LEFT JOIN routine_exercises e ON e.routine_id = r.id
            WHERE r.user_id = $1
            GROUP BY r.id ORDER BY r.position, r.id
            """,
            user_id,
        )
        workouts = await conn.fetch(
            """
            SELECT w.routine_id, w.day, w.title, w.status, w.minutes, w.effort, w.pain, w.notes,
                   w.started_at, w.ended_at, w.client_key,
                   COALESCE(
                       jsonb_agg(jsonb_build_object(
                           'exercise', s.exercise, 'reps', s.reps, 'load_kg', s.load_kg
                       ) ORDER BY s.position, s.id) FILTER (WHERE s.id IS NOT NULL),
                       '[]'::jsonb
                   ) AS sets
            FROM workouts w
            LEFT JOIN workout_sets s ON s.workout_id = w.id
            WHERE w.user_id = $1
            GROUP BY w.id ORDER BY w.day, w.id
            """,
            user_id,
        )
        measurements = await conn.fetch(
            "SELECT day, weight_kg, waist_cm, note FROM body_measurements WHERE user_id = $1 ORDER BY day",
            user_id,
        )
        guidelines = await conn.fetch(
            """
            SELECT g.title, g.body, g.starts_on, g.ends_on, g.for_routines,
                   COALESCE(array_agg(r.routine_id ORDER BY r.routine_id)
                            FILTER (WHERE r.routine_id IS NOT NULL), '{}') AS routine_ids
            FROM guidelines g
            LEFT JOIN guideline_routines r ON r.guideline_id = g.id
            WHERE g.user_id = $1
            GROUP BY g.id ORDER BY g.starts_on, g.id
            """,
            user_id,
        )
        recipes = await conn.fetch(
            """
            SELECT r.id, r.name, r.emoji, r.meal_types, r.minutes, r.steps, r.notes, r.stretch,
                   COALESCE(
                       jsonb_agg(jsonb_build_object(
                           'name', i.name, 'quantity', i.quantity, 'unit', i.unit
                       ) ORDER BY i.position, i.id) FILTER (WHERE i.id IS NOT NULL),
                       '[]'::jsonb
                   ) AS ingredients
            FROM recipes r
            LEFT JOIN recipe_ingredients i ON i.recipe_id = r.id
            WHERE r.user_id = $1
            GROUP BY r.id ORDER BY r.id
            """,
            user_id,
        )
        meals = await conn.fetch(
            """
            SELECT day, slot, recipe_id, title, servings, note, prepared
            FROM meals WHERE user_id = $1 ORDER BY day, slot
            """,
            user_id,
        )
        menu_templates = await conn.fetch(
            """
            SELECT t.name,
                   COALESCE(
                       jsonb_agg(jsonb_build_object(
                           'weekday', m.weekday, 'slot', m.slot, 'recipe_id', m.recipe_id,
                           'title', m.title, 'servings', m.servings, 'note', m.note
                       ) ORDER BY m.weekday, m.slot) FILTER (WHERE m.template_id IS NOT NULL),
                       '[]'::jsonb
                   ) AS meals
            FROM menu_templates t
            LEFT JOIN menu_template_meals m ON m.template_id = t.id
            WHERE t.user_id = $1
            GROUP BY t.id ORDER BY t.id
            """,
            user_id,
        )
        pantry = await conn.fetch(
            "SELECT name, quantity, unit, note FROM pantry_items WHERE user_id = $1 ORDER BY id",
            user_id,
        )
        shopping_checks = await conn.fetch(
            "SELECT week_start, item_key FROM shopping_checks WHERE user_id = $1 ORDER BY 1, 2",
            user_id,
        )
        shopping_sections = await conn.fetch(
            """
            SELECT id, name, position FROM shopping_sections
            WHERE user_id = $1 ORDER BY position, id
            """,
            user_id,
        )
        shopping_assignments = await conn.fetch(
            """
            SELECT name_key AS name, section_id FROM shopping_assignments
            WHERE user_id = $1 ORDER BY name_key
            """,
            user_id,
        )
        shopping_extras = await conn.fetch(
            "SELECT week_start, name, checked FROM shopping_extras WHERE user_id = $1 ORDER BY id",
            user_id,
        )
        accounts = await conn.fetch(
            """
            SELECT a.id, a.name, a.institution, a.kind, a.archived_at IS NOT NULL AS archived,
                   COALESCE(
                       jsonb_agg(jsonb_build_object(
                           'day', v.day, 'value_cents', v.value_cents, 'approximate', v.approximate
                       ) ORDER BY v.day) FILTER (WHERE v.day IS NOT NULL),
                       '[]'::jsonb
                   ) AS values
            FROM accounts a
            LEFT JOIN account_values v ON v.account_id = a.id
            WHERE a.user_id = $1
            GROUP BY a.id ORDER BY a.id
            """,
            user_id,
        )
        categories = await conn.fetch(
            """
            SELECT id, name, monthly_budget_cents, position, archived_at IS NOT NULL AS archived,
                   kind
            FROM categories WHERE user_id = $1 ORDER BY kind, position, id
            """,
            user_id,
        )
        transactions = await conn.fetch(
            """
            SELECT day, description, amount_cents, kind, category_id, account, account_id,
                   source, split_count, paid_by_me, settled
            FROM transactions WHERE user_id = $1 ORDER BY day, id
            """,
            user_id,
        )
        fixed_expenses = await conn.fetch(
            """
            SELECT name, amount_cents, category_id, frequency,
                   to_char(start_month, 'YYYY-MM') AS start_month,
                   to_char(end_month, 'YYYY-MM') AS end_month
            FROM fixed_expenses WHERE user_id = $1 ORDER BY id
            """,
            user_id,
        )
        planned_incomes = await conn.fetch(
            """
            SELECT name, amount_cents, frequency,
                   to_char(start_month, 'YYYY-MM') AS start_month,
                   to_char(end_month, 'YYYY-MM') AS end_month
            FROM planned_incomes WHERE user_id = $1 ORDER BY id
            """,
            user_id,
        )
        savings_goals = await conn.fetch(
            """
            SELECT name, target_cents, target_day, account_id, saved_cents
            FROM savings_goals WHERE user_id = $1 ORDER BY id
            """,
            user_id,
        )
        flat_items = await conn.fetch(
            "SELECT title, notes, status, scope FROM flat_items WHERE user_id = $1 ORDER BY id",
            user_id,
        )
        notes = await conn.fetch(
            "SELECT slug, title, body FROM context_notes WHERE user_id = $1 ORDER BY slug",
            user_id,
        )
    return Backup.model_validate(
        {
            "exported_at": dt.datetime.now(dt.UTC),
            "profile": profile,
            "tasks": _task_records(tasks),
            "events": _event_records(events, event_changes),
            "habits": [dict(row) for row in habits],
            "routines": [dict(row) for row in routines],
            "workouts": [dict(row) for row in workouts],
            "measurements": [dict(row) for row in measurements],
            "guidelines": [dict(row) for row in guidelines],
            "recipes": [dict(row) for row in recipes],
            "meals": [dict(row) for row in meals],
            "menu_templates": [dict(row) for row in menu_templates],
            "pantry": [dict(row) for row in pantry],
            "shopping_checks": [dict(row) for row in shopping_checks],
            "shopping_extras": [dict(row) for row in shopping_extras],
            "shopping_sections": [dict(row) for row in shopping_sections],
            "shopping_assignments": [dict(row) for row in shopping_assignments],
            "shopping_sections_given": await conn.fetchval(
                "SELECT shopping_sections_given FROM profiles WHERE user_id = $1", user_id
            ),
            "pantry_reviewed_at": await conn.fetchval(
                "SELECT pantry_reviewed_at FROM profiles WHERE user_id = $1", user_id
            ),
            "accounts": [dict(row) for row in accounts],
            "categories": [dict(row) for row in categories],
            "transactions": [dict(row) for row in transactions],
            "fixed_expenses": [dict(row) for row in fixed_expenses],
            "planned_incomes": [dict(row) for row in planned_incomes],
            "savings_goals": [dict(row) for row in savings_goals],
            "notes": [dict(row) for row in notes],
            "flat_items": [dict(row) for row in flat_items],
        }
    )


async def ensure_profile_readonly(
    conn: asyncpg.Connection, user_id: int
) -> dict[str, object] | None:
    row = await conn.fetchrow(
        """
        SELECT display_name, timezone, currency, height_cm, target_weight_kg, birth_year, sex,
               activity_level, portion_factor, assistant_notes, shared_expenses, day_routine
        FROM profiles WHERE user_id = $1
        """,
        user_id,
    )
    return dict(row) if row else None


# Import --------------------------------------------------------------------------------------


async def wipe_user_data(conn: asyncpg.Connection, user_id: int) -> None:
    """Delete everything the user has recorded. The account, its sessions and API keys stay."""
    for statement in (
        "DELETE FROM tasks WHERE user_id = $1",
        "DELETE FROM events WHERE user_id = $1",
        "DELETE FROM habits WHERE user_id = $1",
        "DELETE FROM workouts WHERE user_id = $1",
        "DELETE FROM guidelines WHERE user_id = $1",
        "DELETE FROM routines WHERE user_id = $1",
        "DELETE FROM body_measurements WHERE user_id = $1",
        "DELETE FROM meals WHERE user_id = $1",
        "DELETE FROM menu_templates WHERE user_id = $1",
        "DELETE FROM recipes WHERE user_id = $1",
        "DELETE FROM pantry_items WHERE user_id = $1",
        "DELETE FROM shopping_checks WHERE user_id = $1",
        "DELETE FROM shopping_extras WHERE user_id = $1",
        "DELETE FROM shopping_assignments WHERE user_id = $1",
        "DELETE FROM shopping_sections WHERE user_id = $1",
        # Emptied, the account is given the default sections again the next time it opens them.
        "UPDATE profiles SET shopping_sections_given = false WHERE user_id = $1",
        "UPDATE profiles SET pantry_reviewed_at = NULL WHERE user_id = $1",
        "DELETE FROM transactions WHERE user_id = $1",
        "DELETE FROM fixed_expenses WHERE user_id = $1",
        "DELETE FROM planned_incomes WHERE user_id = $1",
        "DELETE FROM savings_goals WHERE user_id = $1",
        "DELETE FROM categories WHERE user_id = $1",
        "DELETE FROM accounts WHERE user_id = $1",
        "DELETE FROM context_notes WHERE user_id = $1",
        "DELETE FROM flat_items WHERE user_id = $1",
        "DELETE FROM assistant_conversations WHERE user_id = $1",
    ):
        await conn.execute(statement, user_id)


async def import_user(
    conn: asyncpg.Connection, user_id: int, backup: Backup, *, replace: bool = False
) -> dict[str, int]:
    """Write a backup into the user's account, all or nothing.

    Without `replace` it merges: rows are added, and where only one can exist (a category name,
    a pantry item and unit, the meal of a day and slot, a note's slug, the measurement of a day, a valuation)
    the document's row wins. With `replace` the account is emptied first.
    """
    async with conn.transaction():
        await ensure_profile(conn, user_id)
        if replace:
            await wipe_user_data(conn, user_id)
        if backup.profile is not None:
            p = backup.profile
            # A copy from before these existed leaves them out: keep what the person saved, so
            # that loading it never changes their serving behind their back.
            sizing = await conn.fetchrow(
                "SELECT birth_year, sex, activity_level, portion_factor FROM profiles"
                " WHERE user_id = $1",
                user_id,
            )
            assert sizing is not None  # noqa: S101 - ensure_profile created it
            kept = {
                name: getattr(p, name) if name in p.model_fields_set else sizing[name]
                for name in ("birth_year", "sex", "activity_level", "portion_factor")
            }
            await conn.execute(
                """
                UPDATE profiles
                SET display_name = $2, timezone = $3, currency = $4, height_cm = $5,
                    target_weight_kg = $6, assistant_notes = $7, shared_expenses = $8,
                    day_routine = $9, birth_year = $10, sex = $11, activity_level = $12,
                    portion_factor = $13
                WHERE user_id = $1
                """,
                user_id,
                p.display_name,
                p.timezone,
                p.currency,
                p.height_cm,
                p.target_weight_kg,
                p.assistant_notes,
                p.shared_expenses,
                p.day_routine.model_dump(mode="json"),
                kept["birth_year"],
                kept["sex"],
                kept["activity_level"],
                kept["portion_factor"],
            )
        # One by one: a task that follows another needs that one's new id.
        task_ids: list[int] = []
        for t in backup.tasks:
            task_ids.append(
                await fetch_id(
                    conn,
                    """
                    INSERT INTO tasks
                        (user_id, title, notes, due_on, done_at, repeat, repeat_day, previous_id)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    RETURNING id
                    """,
                    user_id,
                    t.title,
                    t.notes,
                    t.due_on,
                    t.done_at,
                    t.repeat,
                    t.repeat_day,
                    None if t.follows is None else task_ids[t.follows],
                )
            )
        for e in backup.events:
            event_id = await fetch_id(
                conn,
                """
                INSERT INTO events (user_id, title, starts_on, ends_on, start_time, end_time,
                                    location, notes, repeat, repeat_until)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                RETURNING id
                """,
                user_id,
                e.title,
                e.starts_on,
                e.ends_on,
                e.start_time,
                e.end_time,
                e.location,
                e.notes,
                e.repeat,
                e.repeat_until,
            )
            await conn.executemany(
                """
                INSERT INTO event_exceptions
                    (event_id, occurs_on, cancelled, starts_on, ends_on, start_time, end_time)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                """,
                [
                    (
                        event_id,
                        c.occurs_on,
                        c.cancelled,
                        c.starts_on,
                        c.ends_on,
                        c.start_time,
                        c.end_time,
                    )
                    for c in e.changes
                ],
            )
        for habit in backup.habits:
            habit_id = await conn.fetchval(
                """
                INSERT INTO habits (user_id, name, position, weekdays, archived_at)
                VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END)
                RETURNING id
                """,
                user_id,
                habit.name,
                habit.position,
                sorted(set(habit.weekdays)),
                habit.archived,
            )
            await conn.executemany(
                "INSERT INTO habit_checks (habit_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                [(habit_id, day) for day in habit.checks],
            )

        routine_ids: dict[int, int] = {}
        for routine in backup.routines:
            new_id = await fetch_id(
                conn,
                """
                INSERT INTO routines (user_id, name, notes, weekdays, target_minutes, paused, pause_note, position)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                RETURNING id
                """,
                user_id,
                routine.name,
                routine.notes,
                sorted(set(routine.weekdays)),
                routine.target_minutes,
                routine.paused,
                routine.pause_note,
                routine.position,
            )
            routine_ids[routine.id] = new_id
            await conn.executemany(
                """
                INSERT INTO routine_exercises
                    (routine_id, position, name, catalog_id, sets, reps, load, rest_seconds, notes)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                """,
                [
                    (
                        new_id,
                        position,
                        e.name,
                        # A link the catalog no longer has is left out: the exercise stays.
                        e.catalog_id if e.catalog_id and in_catalog(e.catalog_id) else None,
                        e.sets,
                        e.reps,
                        e.load,
                        e.rest_seconds,
                        e.notes,
                    )
                    for position, e in enumerate(routine.exercises)
                ],
            )
        for w in backup.workouts:
            workout_id = await fetch_id(
                conn,
                """
                INSERT INTO workouts (
                    user_id, routine_id, day, title, status, minutes, effort, pain, notes,
                    started_at, ended_at, client_key
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                -- A workout saved with this key is already here: the document's wins, like
                -- any row where only one can exist.
                ON CONFLICT (user_id, client_key) WHERE client_key IS NOT NULL DO UPDATE
                SET routine_id = EXCLUDED.routine_id, day = EXCLUDED.day,
                    title = EXCLUDED.title, status = EXCLUDED.status,
                    minutes = EXCLUDED.minutes, effort = EXCLUDED.effort,
                    pain = EXCLUDED.pain, notes = EXCLUDED.notes,
                    started_at = EXCLUDED.started_at, ended_at = EXCLUDED.ended_at
                RETURNING id
                """,
                user_id,
                routine_ids.get(w.routine_id) if w.routine_id is not None else None,
                w.day,
                w.title,
                w.status,
                w.minutes,
                w.effort,
                w.pain,
                w.notes,
                w.started_at,
                w.ended_at,
                w.client_key,
            )
            await replace_sets(conn, workout_id, w.sets)
        await conn.executemany(
            """
            INSERT INTO body_measurements (user_id, day, weight_kg, waist_cm, note)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (user_id, day) DO UPDATE
            SET weight_kg = EXCLUDED.weight_kg, waist_cm = EXCLUDED.waist_cm, note = EXCLUDED.note
            """,
            [(user_id, m.day, m.weight_kg, m.waist_cm, m.note) for m in backup.measurements],
        )
        for g in backup.guidelines:
            guideline_id = await fetch_id(
                conn,
                """
                INSERT INTO guidelines (user_id, title, body, starts_on, ends_on, for_routines)
                VALUES ($1, $2, $3, $4, $5, $6)
                RETURNING id
                """,
                user_id,
                g.title,
                g.body,
                g.starts_on,
                g.ends_on,
                bool(g.routine_ids) if g.for_routines is None else g.for_routines,
            )
            # Like a workout's, a routine the document does not bring is left out; the guideline
            # stays about routines, never about training in general.
            await conn.executemany(
                "INSERT INTO guideline_routines (guideline_id, routine_id) VALUES ($1, $2)",
                [(guideline_id, routine_ids[r]) for r in g.routine_ids if r in routine_ids],
            )

        recipe_ids: dict[int, int] = {}
        for recipe in backup.recipes:
            new_id = await fetch_id(
                conn,
                """
                INSERT INTO recipes
                    (user_id, name, meal_types, minutes, steps, notes, stretch, emoji)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                RETURNING id
                """,
                user_id,
                recipe.name,
                recipe.meal_types,
                recipe.minutes,
                recipe.steps,
                recipe.notes,
                [i.model_dump() for i in recipe.stretch],
                recipe.emoji,
            )
            recipe_ids[recipe.id] = new_id
            await conn.executemany(
                """
                INSERT INTO recipe_ingredients (recipe_id, position, name, quantity, unit)
                VALUES ($1, $2, $3, $4, $5)
                """,
                [
                    (new_id, position, i.name, i.quantity, i.unit)
                    for position, i in enumerate(recipe.ingredients)
                ],
            )
        await conn.executemany(
            """
            INSERT INTO meals (user_id, day, slot, recipe_id, title, servings, note, prepared)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (user_id, day, slot) DO UPDATE
            SET recipe_id = EXCLUDED.recipe_id, title = EXCLUDED.title,
                servings = EXCLUDED.servings, note = EXCLUDED.note, prepared = EXCLUDED.prepared
            """,
            [
                (
                    user_id,
                    m.day,
                    m.slot,
                    recipe_ids.get(m.recipe_id) if m.recipe_id is not None else None,
                    m.title,
                    m.servings,
                    m.note,
                    m.prepared,
                )
                for m in backup.meals
            ],
        )
        for template in backup.menu_templates:
            # A template of the same name is the document's: its meals are replaced.
            template_id = await fetch_id(
                conn,
                """
                INSERT INTO menu_templates (user_id, name) VALUES ($1, $2)
                ON CONFLICT (user_id, lower(name)) DO UPDATE SET name = EXCLUDED.name
                RETURNING id
                """,
                user_id,
                template.name,
            )
            await conn.execute(
                "DELETE FROM menu_template_meals WHERE template_id = $1", template_id
            )
            # One meal per day and slot: a repeated one in the document, the last wins.
            meals_of_template = {
                (m.weekday, m.slot): (
                    recipe_ids.get(m.recipe_id) if m.recipe_id is not None else None,
                    m,
                )
                for m in template.meals
            }
            await conn.executemany(
                """
                INSERT INTO menu_template_meals
                    (template_id, weekday, slot, recipe_id, title, servings, note)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                """,
                [
                    (template_id, m.weekday, m.slot, recipe_id, m.title, m.servings, m.note)
                    for recipe_id, m in meals_of_template.values()
                    # A meal whose recipe the document lacks, and with no text, says nothing.
                    if recipe_id is not None or m.title.strip()
                ],
            )
        await conn.executemany(
            """
            INSERT INTO pantry_items (user_id, name, quantity, unit, note)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (user_id, lower(name), unit) DO UPDATE
            SET quantity = EXCLUDED.quantity, note = EXCLUDED.note, updated_at = now()
            """,
            [(user_id, i.name, i.quantity, i.unit, i.note) for i in backup.pantry],
        )
        await conn.executemany(
            """
            INSERT INTO shopping_checks (user_id, week_start, item_key) VALUES ($1, $2, $3)
            ON CONFLICT DO NOTHING
            """,
            [(user_id, c.week_start, c.item_key) for c in backup.shopping_checks],
        )
        await conn.executemany(
            "INSERT INTO shopping_extras (user_id, week_start, name, checked) VALUES ($1, $2, $3, $4)",
            [(user_id, e.week_start, e.name, e.checked) for e in backup.shopping_extras],
        )
        section_ids: dict[int, int] = {}
        for section in backup.shopping_sections:
            section_ids[section.id] = await fetch_id(
                conn,
                """
                INSERT INTO shopping_sections (user_id, name, position) VALUES ($1, $2, $3)
                ON CONFLICT (user_id, lower(name)) DO UPDATE SET position = EXCLUDED.position
                RETURNING id
                """,
                user_id,
                section.name,
                section.position,
            )
        if backup.pantry_reviewed_at is not None:
            # The latest review wins when merging.
            await conn.execute(
                """
                UPDATE profiles SET pantry_reviewed_at = greatest(pantry_reviewed_at, $2)
                WHERE user_id = $1
                """,
                user_id,
                backup.pantry_reviewed_at,
            )
        given = backup.shopping_sections_given
        if given or (given is None and section_ids):
            # Given already, or the document brings its own: no defaults on top of them.
            await conn.execute(
                "UPDATE profiles SET shopping_sections_given = true WHERE user_id = $1", user_id
            )
        await conn.executemany(
            """
            INSERT INTO shopping_assignments (user_id, name_key, section_id) VALUES ($1, $2, $3)
            ON CONFLICT (user_id, name_key) DO UPDATE SET section_id = EXCLUDED.section_id
            """,
            [
                (user_id, name_key(a.name), section_ids[a.section_id])
                for a in backup.shopping_assignments
                if a.section_id in section_ids and name_key(a.name)
            ],
        )

        account_ids: dict[int, int] = {}
        for account in backup.accounts:
            account_id = await fetch_id(
                conn,
                """
                INSERT INTO accounts (user_id, name, institution, kind, archived_at)
                VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END)
                RETURNING id
                """,
                user_id,
                account.name,
                account.institution,
                account.kind,
                account.archived,
            )
            await conn.executemany(
                """
                INSERT INTO account_values (account_id, day, value_cents, approximate)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (account_id, day) DO UPDATE
                SET value_cents = EXCLUDED.value_cents, approximate = EXCLUDED.approximate
                """,
                [(account_id, v.day, v.value_cents, v.approximate) for v in account.values],
            )
            if account.id is not None:
                account_ids[account.id] = account_id
        category_ids: dict[int, int] = {}
        # Merging, a name that is already there keeps the kind it has, which may not be the
        # document's: what pointed to it is then left without a category instead of filing
        # spending under an income category (or the other way round).
        category_kinds: dict[int, str] = {}
        for category in backup.categories:
            saved = await fetch_one(
                conn,
                """
                INSERT INTO categories (user_id, name, monthly_budget_cents, position, archived_at,
                                        kind)
                VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END, $6)
                ON CONFLICT (user_id, lower(name)) DO UPDATE
                SET monthly_budget_cents = EXCLUDED.monthly_budget_cents,
                    position = EXCLUDED.position, archived_at = EXCLUDED.archived_at
                RETURNING id, kind
                """,
                user_id,
                category.name,
                category.monthly_budget_cents,
                category.position,
                category.archived,
                category.kind,
            )
            category_ids[category.id] = saved["id"]
            category_kinds[category.id] = saved["kind"]

        def filed(category_id: int | None, *, income: bool) -> int | None:
            if category_id is None or category_id not in category_ids:
                return None
            fits = (category_kinds[category_id] == "income") == income
            return category_ids[category_id] if fits else None

        await conn.executemany(
            """
            INSERT INTO transactions (user_id, day, description, amount_cents, kind, category_id,
                                      account, source, split_count, paid_by_me, settled,
                                      account_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            """,
            [
                (
                    user_id,
                    t.day,
                    t.description,
                    t.amount_cents,
                    t.kind,
                    filed(t.category_id, income=t.kind == "income"),
                    t.account,
                    t.source,
                    t.split_count,
                    t.paid_by_me,
                    t.settled,
                    account_ids.get(t.account_id) if t.account_id is not None else None,
                )
                for t in backup.transactions
            ],
        )
        await conn.executemany(
            """
            INSERT INTO fixed_expenses
                (user_id, name, amount_cents, category_id, frequency, start_month, end_month)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            """,
            [
                (
                    user_id,
                    f.name,
                    f.amount_cents,
                    filed(f.category_id, income=False),
                    f.frequency,
                    first_day(f.start_month),
                    first_day(f.end_month) if f.end_month else None,
                )
                for f in backup.fixed_expenses
            ],
        )
        await conn.executemany(
            """
            INSERT INTO planned_incomes (user_id, name, amount_cents, frequency, start_month, end_month)
            VALUES ($1, $2, $3, $4, $5, $6)
            """,
            [
                (
                    user_id,
                    i.name,
                    i.amount_cents,
                    i.frequency,
                    first_day(i.start_month),
                    first_day(i.end_month) if i.end_month else None,
                )
                for i in backup.planned_incomes
            ],
        )
        await conn.executemany(
            """
            INSERT INTO savings_goals (user_id, name, target_cents, target_day, account_id, saved_cents)
            VALUES ($1, $2, $3, $4, $5, $6)
            """,
            [
                (
                    user_id,
                    g.name,
                    g.target_cents,
                    g.target_day,
                    account_ids.get(g.account_id) if g.account_id is not None else None,
                    g.saved_cents,
                )
                for g in backup.savings_goals
            ],
        )
        await conn.executemany(
            """
            INSERT INTO context_notes (user_id, slug, title, body) VALUES ($1, $2, $3, $4)
            ON CONFLICT (user_id, slug) DO UPDATE
            SET title = EXCLUDED.title, body = EXCLUDED.body, updated_at = now()
            """,
            [(user_id, n.slug, n.title, n.body) for n in backup.notes],
        )
        await conn.executemany(
            "INSERT INTO flat_items (user_id, title, notes, status, scope) VALUES ($1, $2, $3, $4, $5)",
            [(user_id, i.title, i.notes, i.status, i.scope) for i in backup.flat_items],
        )
    return {
        "tasks": len(backup.tasks),
        "events": len(backup.events),
        "habits": len(backup.habits),
        "routines": len(backup.routines),
        "workouts": len(backup.workouts),
        "measurements": len(backup.measurements),
        "guidelines": len(backup.guidelines),
        "recipes": len(backup.recipes),
        "meals": len(backup.meals),
        "menu_templates": len(backup.menu_templates),
        "pantry": len(backup.pantry),
        "shopping_extras": len(backup.shopping_extras),
        "shopping_sections": len(backup.shopping_sections),
        "accounts": len(backup.accounts),
        "categories": len(backup.categories),
        "transactions": len(backup.transactions),
        "fixed_expenses": len(backup.fixed_expenses),
        "planned_incomes": len(backup.planned_incomes),
        "savings_goals": len(backup.savings_goals),
        "notes": len(backup.notes),
        "flat_items": len(backup.flat_items),
    }


# Routes --------------------------------------------------------------------------------------


@router.get("/export")
async def export_account(user: CurrentUser, conn: ConnectionDep) -> Backup:
    """Everything you have recorded, as one document that `/api/import` accepts."""
    return await export_user(conn, user.id)


@router.post("/import")
async def import_account(
    backup: Backup,
    user: CurrentUser,
    conn: ConnectionDep,
    replace: Annotated[
        bool, Query(description="Empty the account first instead of merging into it.")
    ] = False,
) -> ImportResult:
    """Write a backup into your account. All or nothing: an invalid document changes nothing."""
    return ImportResult(imported=await import_user(conn, user.id, backup, replace=replace))
