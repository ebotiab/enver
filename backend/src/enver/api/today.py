"""One call for the home screen: what today holds in every area."""

import datetime as dt
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel

from ..auth.deps import CurrentUser
from .agenda import AgendaEvent, Habit, Task, agenda_between, habits_on
from .calendars import CalendarRef
from .common import fetch_id
from .deps import ConnectionDep
from .finance import month_spending
from .meals import Meal, meals_between
from .profile import ensure_profile, today_for
from .training import Measurement, Workout, latest_weight, list_routines_for, workouts_between

router = APIRouter(tags=["today"])


class TodayRoutine(BaseModel):
    id: int
    name: str
    paused: bool
    pause_note: str
    target_minutes: int | None
    exercise_count: int
    #: The workout logged today for this routine, if any.
    workout: Workout | None


class TodaySpending(BaseModel):
    month: str
    spent_cents: int
    budget_cents: int | None


class Today(BaseModel):
    date: dt.date
    display_name: str
    #: One's own events and those of the external calendars (with `external`), in order.
    events: list[AgendaEvent]
    #: External calendars that could not be read: their events are missing from `events`.
    unavailable_calendars: list[CalendarRef]
    #: Open tasks due today or overdue, oldest first.
    tasks: list[Task]
    #: Every open task, including undated and future ones.
    open_task_count: int
    #: The habits due today (their weekday), ticked or not.
    habits: list[Habit]
    meals: list[Meal]
    #: Routines planned for this weekday, each with today's workout once logged.
    routines: list[TodayRoutine]
    #: Workouts logged today outside the planned routines.
    other_workouts: list[Workout]
    weight: Measurement | None
    spending: TodaySpending


@router.get("/today")
async def today(
    user: CurrentUser,
    conn: ConnectionDep,
    date: Annotated[
        dt.date | None, Query(description="Default: today in the profile's time zone.")
    ] = None,
) -> Today:
    profile = await ensure_profile(conn, user.id)
    day = date or await today_for(conn, user.id)
    tasks = await conn.fetch(
        """
        SELECT id, title, notes, due_on, false AS done, done_at, repeat
        FROM tasks
        WHERE user_id = $1 AND done_at IS NULL AND due_on <= $2
        ORDER BY due_on, id
        """,
        user.id,
        day,
    )
    open_task_count = await fetch_id(
        conn, "SELECT count(*) FROM tasks WHERE user_id = $1 AND done_at IS NULL", user.id
    )
    workouts = await workouts_between(conn, user.id, day, day)
    by_routine = {w.routine_id: w for w in reversed(workouts) if w.routine_id is not None}
    planned = [
        routine
        for routine in await list_routines_for(conn, user.id)
        if day.isoweekday() in routine.weekdays
    ]
    planned_ids = {routine.id for routine in planned}
    spending = await month_spending(conn, user.id, f"{day:%Y-%m}")
    events, unavailable = await agenda_between(conn, user.id, day, day)
    return Today(
        date=day,
        display_name=profile["display_name"],
        events=events,
        unavailable_calendars=unavailable,
        tasks=[Task(**dict(row)) for row in tasks],
        open_task_count=open_task_count,
        habits=[habit for habit in await habits_on(conn, user.id, day) if habit.due],
        meals=await meals_between(conn, user.id, day, day),
        routines=[
            TodayRoutine(
                id=routine.id,
                name=routine.name,
                paused=routine.paused,
                pause_note=routine.pause_note,
                target_minutes=routine.target_minutes,
                exercise_count=len(routine.exercises),
                workout=by_routine.get(routine.id),
            )
            for routine in planned
        ],
        other_workouts=[w for w in workouts if w.routine_id not in planned_ids],
        weight=await latest_weight(conn, user.id),
        spending=TodaySpending(
            month=spending.month,
            spent_cents=spending.spent_cents,
            budget_cents=spending.budget_cents,
        ),
    )
