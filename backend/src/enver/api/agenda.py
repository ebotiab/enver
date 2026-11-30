"""Agenda: tasks, events (plans and appointments) and daily habits."""

import datetime as dt
from typing import Annotated, Literal, Self

import asyncpg
from fastapi import APIRouter, Query, status
from pydantic import BaseModel, Field, model_validator

from ..auth.deps import CurrentUser
from .common import RowId, fetch_id, fetch_one, not_found
from .deps import ConnectionDep
from .profile import today_for

router = APIRouter(tags=["agenda"])

# Tasks ---------------------------------------------------------------------------------------


class TaskInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=4000)
    due_on: dt.date | None = None
    done: bool = False


class Task(BaseModel):
    id: int
    title: str
    notes: str
    due_on: dt.date | None
    done: bool
    done_at: dt.datetime | None


@router.get("/tasks")
async def list_tasks(
    user: CurrentUser,
    conn: ConnectionDep,
    state: Annotated[Literal["open", "done", "all"], Query()] = "open",
) -> list[Task]:
    """Open tasks by due date (undated last); done ones, the latest 200, newest first."""
    rows = await conn.fetch(
        """
        SELECT id, title, notes, due_on, done_at IS NOT NULL AS done, done_at
        FROM tasks
        WHERE user_id = $1
          AND ($2 = 'all' OR ($2 = 'open' AND done_at IS NULL) OR ($2 = 'done' AND done_at IS NOT NULL))
        ORDER BY done_at DESC NULLS FIRST, due_on NULLS LAST, id
        LIMIT 500
        """,
        user.id,
        state,
    )
    return [Task(**dict(row)) for row in rows]


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
async def create_task(task: TaskInput, user: CurrentUser, conn: ConnectionDep) -> Task:
    row = await fetch_one(
        conn,
        """
        INSERT INTO tasks (user_id, title, notes, due_on, done_at)
        VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END)
        RETURNING id, title, notes, due_on, done_at IS NOT NULL AS done, done_at
        """,
        user.id,
        task.title.strip(),
        task.notes,
        task.due_on,
        task.done,
    )
    return Task(**dict(row))


@router.put("/tasks/{task_id}")
async def update_task(
    task_id: RowId, task: TaskInput, user: CurrentUser, conn: ConnectionDep
) -> Task:
    """Replace a task. Marking it done keeps the first completion time."""
    row = await conn.fetchrow(
        """
        UPDATE tasks
        SET title = $3, notes = $4, due_on = $5,
            done_at = CASE WHEN $6 THEN COALESCE(done_at, now()) END
        WHERE id = $1 AND user_id = $2
        RETURNING id, title, notes, due_on, done_at IS NOT NULL AS done, done_at
        """,
        task_id,
        user.id,
        task.title.strip(),
        task.notes,
        task.due_on,
        task.done,
    )
    if row is None:
        raise not_found("Task")
    return Task(**dict(row))


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id", task_id, user.id
    )
    if deleted is None:
        raise not_found("Task")


# Events --------------------------------------------------------------------------------------


class EventInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    starts_on: dt.date
    #: Last day of an event that spans several; omit for a single day.
    ends_on: dt.date | None = None
    #: Omit both times for an all-day event.
    start_time: dt.time | None = None
    end_time: dt.time | None = None
    location: str = Field(default="", max_length=300)
    notes: str = Field(default="", max_length=4000)

    @model_validator(mode="after")
    def _coherent(self) -> Self:
        if self.ends_on is not None and self.ends_on < self.starts_on:
            raise ValueError("An event cannot end before it starts.")
        if self.end_time is not None and self.start_time is None:
            raise ValueError("An end time needs a start time.")
        if self.ends_on == self.starts_on:
            self.ends_on = None
        return self


class Event(EventInput):
    id: int


async def events_between(
    conn: asyncpg.Connection, user_id: int, start: dt.date, end: dt.date
) -> list[Event]:
    """Events with at least one day in [start, end], in the order they happen."""
    rows = await conn.fetch(
        """
        SELECT id, title, starts_on, ends_on, start_time, end_time, location, notes
        FROM events
        WHERE user_id = $1 AND starts_on <= $3 AND COALESCE(ends_on, starts_on) >= $2
        ORDER BY starts_on, start_time NULLS FIRST, id
        """,
        user_id,
        start,
        end,
    )
    return [Event(**dict(row)) for row in rows]


@router.get("/events")
async def list_events(
    user: CurrentUser,
    conn: ConnectionDep,
    start: Annotated[dt.date, Query(description="First day, inclusive.")],
    end: Annotated[dt.date, Query(description="Last day, inclusive.")],
) -> list[Event]:
    return await events_between(conn, user.id, start, end)


@router.post("/events", status_code=status.HTTP_201_CREATED)
async def create_event(event: EventInput, user: CurrentUser, conn: ConnectionDep) -> Event:
    event_id = await fetch_id(
        conn,
        """
        INSERT INTO events (user_id, title, starts_on, ends_on, start_time, end_time, location, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id
        """,
        user.id,
        event.title.strip(),
        event.starts_on,
        event.ends_on,
        event.start_time,
        event.end_time,
        event.location,
        event.notes,
    )
    return Event(id=event_id, **event.model_dump())


@router.put("/events/{event_id}")
async def update_event(
    event_id: RowId, event: EventInput, user: CurrentUser, conn: ConnectionDep
) -> Event:
    updated = await conn.fetchval(
        """
        UPDATE events
        SET title = $3, starts_on = $4, ends_on = $5, start_time = $6, end_time = $7,
            location = $8, notes = $9
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        event_id,
        user.id,
        event.title.strip(),
        event.starts_on,
        event.ends_on,
        event.start_time,
        event.end_time,
        event.location,
        event.notes,
    )
    if updated is None:
        raise not_found("Event")
    return Event(id=event_id, **event.model_dump())


@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(event_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM events WHERE id = $1 AND user_id = $2 RETURNING id", event_id, user.id
    )
    if deleted is None:
        raise not_found("Event")


# Habits --------------------------------------------------------------------------------------


class HabitInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    position: int = Field(default=0, ge=0, le=10_000)


class Habit(BaseModel):
    id: int
    name: str
    position: int
    #: Ticked on the day asked for.
    done: bool


async def habits_on(conn: asyncpg.Connection, user_id: int, day: dt.date) -> list[Habit]:
    rows = await conn.fetch(
        """
        SELECT h.id, h.name, h.position, c.habit_id IS NOT NULL AS done
        FROM habits h
        LEFT JOIN habit_checks c ON c.habit_id = h.id AND c.day = $2
        WHERE h.user_id = $1 AND h.archived_at IS NULL
        ORDER BY h.position, h.id
        """,
        user_id,
        day,
    )
    return [Habit(**dict(row)) for row in rows]


@router.get("/habits")
async def list_habits(
    user: CurrentUser,
    conn: ConnectionDep,
    day: Annotated[dt.date | None, Query(description="Default: today.")] = None,
) -> list[Habit]:
    """The habits, each with whether it is ticked on `day`."""
    return await habits_on(conn, user.id, day or await today_for(conn, user.id))


@router.post("/habits", status_code=status.HTTP_201_CREATED)
async def create_habit(habit: HabitInput, user: CurrentUser, conn: ConnectionDep) -> Habit:
    habit_id = await fetch_id(
        conn,
        "INSERT INTO habits (user_id, name, position) VALUES ($1, $2, $3) RETURNING id",
        user.id,
        habit.name.strip(),
        habit.position,
    )
    return Habit(id=habit_id, name=habit.name.strip(), position=habit.position, done=False)


@router.put("/habits/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def update_habit(
    habit_id: RowId, habit: HabitInput, user: CurrentUser, conn: ConnectionDep
) -> None:
    updated = await conn.fetchval(
        "UPDATE habits SET name = $3, position = $4 WHERE id = $1 AND user_id = $2 RETURNING id",
        habit_id,
        user.id,
        habit.name.strip(),
        habit.position,
    )
    if updated is None:
        raise not_found("Habit")


@router.delete("/habits/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_habit(habit_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a habit and its history."""
    deleted = await conn.fetchval(
        "DELETE FROM habits WHERE id = $1 AND user_id = $2 RETURNING id", habit_id, user.id
    )
    if deleted is None:
        raise not_found("Habit")


@router.put("/habits/{habit_id}/checks/{day}", status_code=status.HTTP_204_NO_CONTENT)
async def check_habit(
    habit_id: RowId, day: dt.date, user: CurrentUser, conn: ConnectionDep
) -> None:
    """Tick a habit on a day. Ticking it twice changes nothing."""
    ticked = await conn.fetchval(
        """
        INSERT INTO habit_checks (habit_id, day)
        SELECT id, $3 FROM habits WHERE id = $1 AND user_id = $2
        ON CONFLICT (habit_id, day) DO UPDATE SET day = EXCLUDED.day
        RETURNING habit_id
        """,
        habit_id,
        user.id,
        day,
    )
    if ticked is None:
        raise not_found("Habit")


@router.delete("/habits/{habit_id}/checks/{day}", status_code=status.HTTP_204_NO_CONTENT)
async def uncheck_habit(
    habit_id: RowId, day: dt.date, user: CurrentUser, conn: ConnectionDep
) -> None:
    owned = await conn.fetchval(
        "SELECT id FROM habits WHERE id = $1 AND user_id = $2", habit_id, user.id
    )
    if owned is None:
        raise not_found("Habit")
    await conn.execute("DELETE FROM habit_checks WHERE habit_id = $1 AND day = $2", habit_id, day)
