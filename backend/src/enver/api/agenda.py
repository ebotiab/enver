"""Agenda: tasks, events (plans and appointments) and habits."""

import datetime as dt
from typing import Annotated, Literal, Self

import asyncpg
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator

from ..auth.deps import CurrentUser
from ..habits import EVERY_DAY, streaks
from ..recurrence import Repeat, is_occurrence, next_due, occurrences
from .calendars import CalendarRef, external_between
from .common import RowId, fetch_id, fetch_one, not_found
from .deps import ConnectionDep
from .profile import today_for, zone_for

router = APIRouter(tags=["agenda"])

# Tasks ---------------------------------------------------------------------------------------


class TaskInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=4000)
    due_on: dt.date | None = None
    done: bool = False
    #: Completing a repeating task brings the next one, due a week, a month or a year later.
    #: A monthly or yearly one keeps the day of the month of its date: one of the 31st falls on
    #: the last day of shorter months. `null` stops repeating; the completed ones stay.
    repeat: Repeat | None = None

    @model_validator(mode="after")
    def _repeat_has_a_date(self) -> Self:
        if self.repeat is not None and self.due_on is None:
            raise ValueError("A repeating task needs a due date.")
        return self


class TaskDone(BaseModel):
    done: bool


class Task(BaseModel):
    id: int
    title: str
    notes: str
    due_on: dt.date | None
    done: bool
    done_at: dt.datetime | None
    repeat: Repeat | None


def _task(row: asyncpg.Record) -> Task:
    """A task from a row of its columns plus `repeat_day`, which only the next occurrence needs."""
    return Task(**{key: value for key, value in dict(row).items() if key != "repeat_day"})


async def _follow_up(conn: asyncpg.Connection, user_id: int, row: asyncpg.Record) -> None:
    """Keep a repeating task's next occurrence in step with whether the task is done.

    Done: its next exists, once (`previous_id` is unique, so a second completion, even a
    concurrent one, adds nothing). Open again: its next goes away while it is still as it was
    made, so unticking leaves no duplicate. One that was completed or changed (its date, its
    words, its repetition) stays, and stays the next: ticking again adds no other.
    """
    if not row["done"]:
        following = await conn.fetchrow(
            """
            SELECT id, title, notes, due_on, repeat, repeat_day FROM tasks
            WHERE previous_id = $1 AND user_id = $2 AND done_at IS NULL
            FOR UPDATE
            """,
            row["id"],
            user_id,
        )
        if following is not None and _as_made(row, following):
            await conn.execute(
                "DELETE FROM tasks WHERE id = $1 AND user_id = $2", following["id"], user_id
            )
        return
    if row["repeat"] is None:
        return
    await conn.execute(
        """
        INSERT INTO tasks (user_id, title, notes, due_on, repeat, repeat_day, previous_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (previous_id) DO NOTHING
        """,
        user_id,
        row["title"],
        row["notes"],
        next_due(row["due_on"], row["repeat"], row["repeat_day"]),
        row["repeat"],
        row["repeat_day"],
        row["id"],
    )


def _as_made(task: asyncpg.Record, following: asyncpg.Record) -> bool:
    """Whether `following` is still the next of `task` exactly as completing it made it."""
    if (following["title"], following["notes"]) != (task["title"], task["notes"]):
        return False
    if task["repeat"] is None:
        # The task stopped repeating as it was reopened: its words are all there is to compare.
        return True
    return (following["due_on"], following["repeat"], following["repeat_day"]) == (
        next_due(task["due_on"], task["repeat"], task["repeat_day"]),
        task["repeat"],
        task["repeat_day"],
    )


@router.get("/tasks")
async def list_tasks(
    user: CurrentUser,
    conn: ConnectionDep,
    state: Annotated[Literal["open", "done", "all"], Query()] = "open",
) -> list[Task]:
    """Open tasks by due date (undated last); done ones, the latest 200, newest first."""
    rows = await conn.fetch(
        """
        SELECT id, title, notes, due_on, done_at IS NOT NULL AS done, done_at, repeat, repeat_day
        FROM tasks
        WHERE user_id = $1
          AND ($2 = 'all' OR ($2 = 'open' AND done_at IS NULL) OR ($2 = 'done' AND done_at IS NOT NULL))
        ORDER BY done_at DESC NULLS FIRST, due_on NULLS LAST, id
        LIMIT 500
        """,
        user.id,
        state,
    )
    return [_task(row) for row in rows]


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
async def create_task(task: TaskInput, user: CurrentUser, conn: ConnectionDep) -> Task:
    """Add a task. One created already done and repeating brings its next at once."""
    async with conn.transaction():
        row = await fetch_one(
            conn,
            """
            INSERT INTO tasks (user_id, title, notes, due_on, done_at, repeat, repeat_day)
            VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END, $6,
                    CASE WHEN $6::text IS NOT NULL THEN EXTRACT(DAY FROM $4::date) END)
            RETURNING id, title, notes, due_on, done_at IS NOT NULL AS done, done_at, repeat, repeat_day
            """,
            user.id,
            task.title.strip(),
            task.notes,
            task.due_on,
            task.done,
            task.repeat,
        )
        await _follow_up(conn, user.id, row)
    return _task(row)


@router.put("/tasks/{task_id}")
async def update_task(
    task_id: RowId, task: TaskInput, user: CurrentUser, conn: ConnectionDep
) -> Task:
    """Replace a task. Marking it done keeps the first completion time.

    A repeating task brings its next when marked done and takes it back when unmarked (see
    `repeat`). Changing its date changes the day of the month it repeats on; editing anything
    else keeps it, so a task of the 31st that fell on the 28th goes back to the 31st.
    """
    async with conn.transaction():
        row = await conn.fetchrow(
            """
            UPDATE tasks
            SET title = $3, notes = $4, due_on = $5,
                done_at = CASE WHEN $6 THEN COALESCE(done_at, now()) END,
                repeat = $7,
                repeat_day = CASE
                    WHEN $7::text IS NULL THEN NULL
                    WHEN repeat = $7 AND due_on = $5 THEN repeat_day
                    ELSE EXTRACT(DAY FROM $5::date)
                END
            WHERE id = $1 AND user_id = $2
            RETURNING id, title, notes, due_on, done_at IS NOT NULL AS done, done_at, repeat, repeat_day
            """,
            task_id,
            user.id,
            task.title.strip(),
            task.notes,
            task.due_on,
            task.done,
            task.repeat,
        )
        if row is None:
            raise not_found("Task")
        await _follow_up(conn, user.id, row)
    return _task(row)


@router.put("/tasks/{task_id}/done")
async def mark_task(task_id: RowId, mark: TaskDone, user: CurrentUser, conn: ConnectionDep) -> Task:
    """Mark a task done or open again, and nothing else of it.

    For a tick, which may arrive late or twice without harm (a retry after a lost answer,
    another device): unlike replacing the task, it cannot undo an edit made meanwhile, and one
    that changes nothing does nothing. It keeps the first completion time, and a repeating task
    brings its next when it becomes done and takes it back when it is opened again (see
    `repeat`), never because the same tick came again.
    """
    async with conn.transaction():
        # Locked, so that two ticks at once see each other: only one of them changes the task.
        was_done = await conn.fetchval(
            "SELECT done_at IS NOT NULL FROM tasks WHERE id = $1 AND user_id = $2 FOR UPDATE",
            task_id,
            user.id,
        )
        if was_done is None:
            raise not_found("Task")
        row = await fetch_one(
            conn,
            """
            UPDATE tasks
            SET done_at = CASE WHEN $3 THEN COALESCE(done_at, now()) END
            WHERE id = $1 AND user_id = $2
            RETURNING id, title, notes, due_on, done_at IS NOT NULL AS done, done_at, repeat, repeat_day
            """,
            task_id,
            user.id,
            mark.done,
        )
        if was_done != mark.done:
            await _follow_up(conn, user.id, row)
    return _task(row)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id", task_id, user.id
    )
    if deleted is None:
        raise not_found("Task")


# Events --------------------------------------------------------------------------------------


class When(BaseModel):
    """The days and times of an event, or of one occurrence of a repeating one."""

    starts_on: dt.date
    #: Last day of an event that spans several; omit for a single day.
    ends_on: dt.date | None = None
    #: Omit both times for an all-day event. Local times: they keep their hour when the clocks
    #: change.
    start_time: dt.time | None = None
    end_time: dt.time | None = None

    @model_validator(mode="after")
    def _coherent(self) -> Self:
        if self.ends_on is not None and self.ends_on < self.starts_on:
            raise ValueError("An event cannot end before it starts.")
        if self.end_time is not None and self.start_time is None:
            raise ValueError("An end time needs a start time.")
        if self.ends_on == self.starts_on:
            self.ends_on = None
        return self


class EventFields(When):
    title: str = Field(min_length=1, max_length=200)
    location: str = Field(default="", max_length=300)
    notes: str = Field(default="", max_length=4000)
    #: Repeat every week, month or year from `starts_on`. A monthly or yearly one keeps its day:
    #: one of the 31st falls on the last day of shorter months.
    repeat: Repeat | None = None
    #: The last day an occurrence may start; omit to repeat forever.
    repeat_until: dt.date | None = None


class EventInput(EventFields):
    @model_validator(mode="after")
    def _repeat_until(self) -> Self:
        if self.repeat_until is not None:
            if self.repeat is None:
                raise ValueError("Only a repeating event has a last day to repeat.")
            if self.repeat_until < self.starts_on:
                raise ValueError("An event cannot stop repeating before it starts.")
        return self


class Event(EventFields):
    """An event; in a list of days, one occurrence of it (which may be moved past the series'
    `repeat_until`).

    An occurrence of a repeating event carries the series' `id` and words, its own days and
    times, and `occurs_on`: the day it falls on in the series, which names it to move or cancel
    it (`/api/events/{id}/occurrences/{occurs_on}`), even once moved. `null` for a single event
    and for the series itself (`GET /api/events/{id}`).
    """

    id: int
    occurs_on: dt.date | None = None


#: The widest range of days the list of events answers: two years.
MAX_RANGE_DAYS = 730


def _span(event: asyncpg.Record) -> int:
    """How many days an event lasts after the one it starts on."""
    return ((event["ends_on"] or event["starts_on"]) - event["starts_on"]).days


def _occurrence(series: asyncpg.Record, occurs_on: dt.date, when: When) -> Event:
    return Event(
        **{**dict(series), **when.model_dump()},
        occurs_on=occurs_on,
    )


def _expand(
    series: asyncpg.Record, changes: dict[dt.date, asyncpg.Record], start: dt.date, end: dt.date
) -> list[Event]:
    """The occurrences of a repeating event with a day in [start, end], changes applied."""
    span = _span(series)
    first, repeat, until = series["starts_on"], series["repeat"], series["repeat_until"]
    found = []
    for day in occurrences(first, repeat, until, start, end, span):
        if day not in changes:
            ends_on = day + dt.timedelta(days=span) if span else None
            times = When(
                starts_on=day,
                ends_on=ends_on,
                start_time=series["start_time"],
                end_time=series["end_time"],
            )
            found.append(_occurrence(series, day, times))
    for occurs_on, change in changes.items():
        # A change of a day the series no longer has (its pattern was edited) is kept, unused.
        if change["cancelled"] or not is_occurrence(first, repeat, until, occurs_on):
            continue
        if change["starts_on"] <= end and (change["ends_on"] or change["starts_on"]) >= start:
            moved = When(**{key: change[key] for key in When.model_fields})
            found.append(_occurrence(series, occurs_on, moved))
    return found


def _order(event: Event) -> tuple[dt.date, bool, dt.time, int]:
    return (event.starts_on, event.start_time is not None, event.start_time or dt.time(), event.id)


class ExternalSource(BaseModel):
    """Where an event of an external calendar comes from (`api/calendars.py`)."""

    calendar_id: int
    calendar_name: str
    #: The event's iCal UID and the occurrence's start: tells it apart from the others.
    uid: str


class AgendaEvent(EventFields):
    """An event in a list of days: one's own (an `Event`, with its `id` and `occurs_on`) or
    one of an external calendar, with `external` and no `id`: it is read-only, and only
    changes in the calendar it comes from."""

    id: int | None
    occurs_on: dt.date | None = None
    external: ExternalSource | None = None


def _agenda_order(event: AgendaEvent) -> tuple[dt.date, bool, dt.time, bool, int, str]:
    return (
        event.starts_on,
        event.start_time is not None,
        event.start_time or dt.time(),
        event.external is not None,
        event.id or 0,
        event.external.uid if event.external else "",
    )


async def agenda_between(
    conn: asyncpg.Connection, user_id: int, start: dt.date, end: dt.date
) -> tuple[list[AgendaEvent], list[CalendarRef]]:
    """One's own events and those of one's external calendars with a day in [start, end], in
    the order they happen (one's own first at the same time), and the external calendars that
    could not be read: their events are missing, one's own are all there."""
    own = [
        AgendaEvent(**event.model_dump())
        for event in await events_between(conn, user_id, start, end)
    ]
    found, unavailable = await external_between(
        conn, user_id, start, end, await zone_for(conn, user_id)
    )
    external = [
        AgendaEvent(
            id=None,
            title=occurrence.title,
            location=occurrence.location,
            notes=occurrence.notes,
            starts_on=occurrence.starts_on,
            ends_on=occurrence.ends_on,
            start_time=occurrence.start_time,
            end_time=occurrence.end_time,
            external=ExternalSource(
                calendar_id=calendar.id, calendar_name=calendar.name, uid=occurrence.uid
            ),
        )
        for calendar, occurrence in found
    ]
    return sorted(own + external, key=_agenda_order), unavailable


async def events_between(
    conn: asyncpg.Connection, user_id: int, start: dt.date, end: dt.date
) -> list[Event]:
    """Events with at least one day in [start, end], in the order they happen.

    A repeating event appears once per occurrence in the range, as moved; cancelled ones do not.
    """
    rows = await conn.fetch(
        """
        SELECT id, title, starts_on, ends_on, start_time, end_time, location, notes, repeat,
               repeat_until
        FROM events e
        WHERE user_id = $1 AND (
            (repeat IS NULL AND starts_on <= $3 AND COALESCE(ends_on, starts_on) >= $2)
            OR (repeat IS NOT NULL AND starts_on <= $3 AND (
                repeat_until IS NULL
                OR repeat_until + (COALESCE(ends_on, starts_on) - starts_on) >= $2))
            OR (repeat IS NOT NULL AND EXISTS (
                SELECT FROM event_exceptions x
                WHERE x.event_id = e.id AND NOT x.cancelled
                  AND x.starts_on <= $3 AND COALESCE(x.ends_on, x.starts_on) >= $2))
        )
        """,
        user_id,
        start,
        end,
    )
    repeating = [row["id"] for row in rows if row["repeat"] is not None]
    changes: dict[int, dict[dt.date, asyncpg.Record]] = {}
    if repeating:
        for change in await conn.fetch(
            """
            SELECT x.event_id, x.occurs_on, x.cancelled, x.starts_on, x.ends_on, x.start_time,
                   x.end_time
            FROM event_exceptions x JOIN events e ON e.id = x.event_id
            WHERE e.user_id = $1 AND x.event_id = ANY($2::bigint[])
            """,
            user_id,
            repeating,
        ):
            changes.setdefault(change["event_id"], {})[change["occurs_on"]] = change
    found = []
    for row in rows:
        if row["repeat"] is None:
            found.append(Event(**dict(row)))
        else:
            found.extend(_expand(row, changes.get(row["id"], {}), start, end))
    return sorted(found, key=_order)


async def _series(conn: asyncpg.Connection, user_id: int, event_id: int) -> asyncpg.Record:
    row = await conn.fetchrow(
        """
        SELECT id, title, starts_on, ends_on, start_time, end_time, location, notes, repeat,
               repeat_until
        FROM events WHERE id = $1 AND user_id = $2
        """,
        event_id,
        user_id,
    )
    if row is None:
        raise not_found("Event")
    return row


@router.get("/events")
async def list_events(
    user: CurrentUser,
    conn: ConnectionDep,
    start: Annotated[dt.date, Query(description="First day, inclusive.")],
    end: Annotated[dt.date, Query(description="Last day, inclusive.")],
) -> list[AgendaEvent]:
    """The events with a day in the range; a repeating one once per occurrence.

    Those of the external calendars come too, with `external` and no `id` (read-only). A
    calendar that cannot be read leaves its events out: `GET /api/calendars` says which.
    The range goes forward and spans at most two years: wider, ask in parts.
    """
    if end < start or (end - start).days > MAX_RANGE_DAYS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"The range must go forward and span at most {MAX_RANGE_DAYS + 1} days.",
        )
    events, _ = await agenda_between(conn, user.id, start, end)
    return events


@router.get("/events/{event_id}")
async def get_event(event_id: RowId, user: CurrentUser, conn: ConnectionDep) -> Event:
    """An event as it was saved: for a repeating one, the series, to edit all of it."""
    return Event(**dict(await _series(conn, user.id, event_id)))


@router.post("/events", status_code=status.HTTP_201_CREATED)
async def create_event(event: EventInput, user: CurrentUser, conn: ConnectionDep) -> Event:
    event_id = await fetch_id(
        conn,
        """
        INSERT INTO events (user_id, title, starts_on, ends_on, start_time, end_time, location,
                            notes, repeat, repeat_until)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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
        event.repeat,
        event.repeat_until,
    )
    return Event(id=event_id, **event.model_dump(exclude={"title"}), title=event.title.strip())


@router.put("/events/{event_id}")
async def update_event(
    event_id: RowId, event: EventInput, user: CurrentUser, conn: ConnectionDep
) -> Event:
    """Replace an event; for a repeating one, the whole series.

    Moved and cancelled occurrences stay as they are while their day is still in the series.
    """
    updated = await conn.fetchval(
        """
        UPDATE events
        SET title = $3, starts_on = $4, ends_on = $5, start_time = $6, end_time = $7,
            location = $8, notes = $9, repeat = $10, repeat_until = $11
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
        event.repeat,
        event.repeat_until,
    )
    if updated is None:
        raise not_found("Event")
    return Event(id=event_id, **event.model_dump(exclude={"title"}), title=event.title.strip())


@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(event_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete an event; for a repeating one, every occurrence."""
    deleted = await conn.fetchval(
        "DELETE FROM events WHERE id = $1 AND user_id = $2 RETURNING id", event_id, user.id
    )
    if deleted is None:
        raise not_found("Event")


async def _series_with_day(
    conn: asyncpg.Connection, user_id: int, event_id: int, day: dt.date
) -> asyncpg.Record:
    """The user's repeating event that has an occurrence on `day`, or a 404."""
    series = await _series(conn, user_id, event_id)
    if series["repeat"] is None or not is_occurrence(
        series["starts_on"], series["repeat"], series["repeat_until"], day
    ):
        raise not_found("Occurrence")
    return series


@router.put("/events/{event_id}/occurrences/{day}")
async def move_occurrence(
    event_id: RowId, day: dt.date, when: When, user: CurrentUser, conn: ConnectionDep
) -> Event:
    """Move one occurrence of a repeating event (named by the day it falls on in the series) to
    other days or times. The others do not change; moving it again replaces the move."""
    series = await _series_with_day(conn, user.id, event_id, day)
    moved = _occurrence(series, day, when)
    await conn.execute(
        """
        INSERT INTO event_exceptions
            (event_id, occurs_on, cancelled, starts_on, ends_on, start_time, end_time)
        VALUES ($1, $2, false, $3, $4, $5, $6)
        ON CONFLICT (event_id, occurs_on) DO UPDATE
        SET cancelled = false, starts_on = $3, ends_on = $4, start_time = $5, end_time = $6
        """,
        event_id,
        day,
        when.starts_on,
        when.ends_on,
        when.start_time,
        when.end_time,
    )
    return moved


@router.delete("/events/{event_id}/occurrences/{day}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_occurrence(
    event_id: RowId, day: dt.date, user: CurrentUser, conn: ConnectionDep
) -> None:
    """Cancel one occurrence of a repeating event; the others do not change."""
    await _series_with_day(conn, user.id, event_id, day)
    await conn.execute(
        """
        INSERT INTO event_exceptions (event_id, occurs_on, cancelled) VALUES ($1, $2, true)
        ON CONFLICT (event_id, occurs_on) DO UPDATE
        SET cancelled = true, starts_on = NULL, ends_on = NULL, start_time = NULL, end_time = NULL
        """,
        event_id,
        day,
    )


# Habits --------------------------------------------------------------------------------------

type Weekdays = Annotated[
    list[Annotated[int, Field(ge=1, le=7)]], Field(min_length=1, max_length=7)
]


class HabitInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    #: Its place in the list. `null` keeps it; a new habit goes at 0.
    position: int | None = Field(default=None, ge=0, le=10_000)
    #: ISO weekdays it is due on, 1 Monday … 7 Sunday. `null` keeps them; a new habit is due
    #: every day.
    weekdays: Weekdays | None = None
    #: An archived habit leaves Hoy and the list and keeps its history; `false` brings it back.
    #: `null` keeps it as it is.
    archived: bool | None = None


class Habit(BaseModel):
    id: int
    name: str
    position: int
    weekdays: list[int]
    archived: bool
    #: The first day of its history: the day it was created, or its first tick if earlier
    #: (a habit brought from a backup).
    since: dt.date
    #: Ticked on the day asked for.
    done: bool
    #: Due on the day asked for (its weekday is one of `weekdays`).
    due: bool
    #: Due days in a row ticked up to the day asked for; that day, not ticked yet, does not
    #: break it.
    current_streak: int
    #: The longest run of due days ticked, up to the day asked for.
    best_streak: int


class HabitCheck(BaseModel):
    habit_id: int
    day: dt.date


class HabitOrder(BaseModel):
    #: The habits in their new order; the first goes first.
    ids: list[RowId] = Field(min_length=1, max_length=500)


async def habits_on(
    conn: asyncpg.Connection, user_id: int, day: dt.date, *, archived: bool = False
) -> list[Habit]:
    """The habits (the archived ones instead with `archived`), as they stand on `day`."""
    rows = await conn.fetch(
        """
        SELECT h.id, h.name, h.position, h.weekdays, h.archived_at IS NOT NULL AS archived,
               h.created_at,
               COALESCE(array_agg(c.day) FILTER (WHERE c.day IS NOT NULL), '{}') AS checks
        FROM habits h
        LEFT JOIN habit_checks c ON c.habit_id = h.id
        WHERE h.user_id = $1 AND (h.archived_at IS NOT NULL) = $2
        GROUP BY h.id
        ORDER BY h.position, h.id
        """,
        user_id,
        archived,
    )
    zone = await zone_for(conn, user_id)
    habits = []
    for row in rows:
        weekdays = sorted(row["weekdays"])
        checks = set(row["checks"])
        since = min([*checks, row["created_at"].astimezone(zone).date()])
        streak = streaks(checks, frozenset(weekdays), day)
        habits.append(
            Habit(
                id=row["id"],
                name=row["name"],
                position=row["position"],
                weekdays=weekdays,
                archived=row["archived"],
                since=since,
                done=day in checks,
                due=day.isoweekday() in weekdays,
                current_streak=streak.current,
                best_streak=streak.best,
            )
        )
    return habits


@router.get("/habits")
async def list_habits(
    user: CurrentUser,
    conn: ConnectionDep,
    day: Annotated[dt.date | None, Query(description="Default: today.")] = None,
    archived: Annotated[bool, Query(description="The archived habits instead.")] = False,
) -> list[Habit]:
    """The habits in their order, each with whether it is due and ticked on `day`, and its
    streaks up to then."""
    return await habits_on(conn, user.id, day or await today_for(conn, user.id), archived=archived)


@router.get("/habits/checks")
async def list_habit_checks(
    user: CurrentUser,
    conn: ConnectionDep,
    start: dt.date,
    end: dt.date,
) -> list[HabitCheck]:
    """Every tick between `start` and `end`, both included, archived habits too. At most 400
    days."""
    if end < start or (end - start).days > 400:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The range must be 0 to 400 days."
        )
    rows = await conn.fetch(
        """
        SELECT c.habit_id, c.day
        FROM habit_checks c JOIN habits h ON h.id = c.habit_id
        WHERE h.user_id = $1 AND c.day BETWEEN $2 AND $3
        ORDER BY c.day, c.habit_id
        """,
        user.id,
        start,
        end,
    )
    return [HabitCheck(**dict(row)) for row in rows]


@router.post("/habits", status_code=status.HTTP_201_CREATED)
async def create_habit(habit: HabitInput, user: CurrentUser, conn: ConnectionDep) -> Habit:
    weekdays = sorted(set(habit.weekdays or EVERY_DAY))
    archived = bool(habit.archived)
    position = habit.position or 0
    habit_id = await fetch_id(
        conn,
        """
        INSERT INTO habits (user_id, name, position, weekdays, archived_at)
        VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END)
        RETURNING id
        """,
        user.id,
        habit.name.strip(),
        position,
        weekdays,
        archived,
    )
    today = await today_for(conn, user.id)
    return Habit(
        id=habit_id,
        name=habit.name.strip(),
        position=position,
        weekdays=weekdays,
        archived=archived,
        since=today,
        done=False,
        due=today.isoweekday() in weekdays,
        current_streak=0,
        best_streak=0,
    )


@router.put("/habits/order", status_code=status.HTTP_204_NO_CONTENT)
async def order_habits(order: HabitOrder, user: CurrentUser, conn: ConnectionDep) -> None:
    """Put the habits in this order. Habits left out keep their place."""
    if len(set(order.ids)) != len(order.ids):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A habit appears twice.")
    async with conn.transaction():
        updated = await conn.fetchval(
            """
            WITH moved AS (
                UPDATE habits h SET position = o.ord - 1
                FROM unnest($2::BIGINT[]) WITH ORDINALITY AS o (id, ord)
                WHERE h.id = o.id AND h.user_id = $1
                RETURNING h.id
            )
            SELECT count(*) FROM moved
            """,
            user.id,
            order.ids,
        )
        if updated != len(order.ids):
            raise not_found("Habit")  # rolls the transaction back


@router.put("/habits/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def update_habit(
    habit_id: RowId, habit: HabitInput, user: CurrentUser, conn: ConnectionDep
) -> None:
    updated = await conn.fetchval(
        """
        UPDATE habits
        SET name = $3, position = COALESCE($4, position), weekdays = COALESCE($5, weekdays),
            archived_at = CASE
                WHEN $6::BOOLEAN IS NULL THEN archived_at
                WHEN $6 THEN COALESCE(archived_at, now())
            END
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        habit_id,
        user.id,
        habit.name.strip(),
        habit.position,
        sorted(set(habit.weekdays)) if habit.weekdays else None,
        habit.archived,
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
