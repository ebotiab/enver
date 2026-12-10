"""Training: routines with their exercises, the workouts done and body measurements."""

import datetime as dt
import uuid
from typing import Annotated, Literal, Self

import asyncpg
from fastapi import APIRouter, HTTPException, Query, Response, status
from fastapi.exceptions import RequestValidationError
from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    Field,
    StringConstraints,
    model_validator,
)

from ..auth.deps import CurrentUser
from ..exercises import exists as in_catalog
from ..progress import SetDone, exercise_key, load_history, sessions_by_exercise
from .common import RowId, fetch_id, not_found
from .deps import ConnectionDep

router = APIRouter(tags=["training"])

# Routines ------------------------------------------------------------------------------------


class Exercise(BaseModel):
    #: Its own name: the catalog's is only where it starts, and its history follows this one.
    name: str = Field(min_length=1, max_length=120)
    #: The exercise of the catalog it is (`GET /api/exercises`), if it is linked to one. Saving
    #: a routine refuses an id the catalog does not have (`check_catalog`); reading never does,
    #: so a routine stays readable whatever the catalog becomes.
    catalog_id: str | None = Field(default=None, max_length=120)
    sets: int | None = Field(default=None, gt=0, le=50)
    #: Free text: "10-12", "30 s", "al fallo".
    reps: str = Field(default="", max_length=60)
    load: str = Field(default="", max_length=60)
    rest_seconds: int | None = Field(default=None, ge=0, le=3600)
    notes: str = Field(default="", max_length=1000)


class RoutineInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=4000)
    #: ISO weekdays it is planned on: 1 Monday … 7 Sunday.
    weekdays: list[Annotated[int, Field(ge=1, le=7)]] = Field(default_factory=list, max_length=7)
    target_minutes: int | None = Field(default=None, gt=0, le=600)
    #: A paused routine stays in the plan, marked as on hold, and is not counted as pending.
    paused: bool = False
    pause_note: str = Field(default="", max_length=1000)
    position: int = Field(default=0, ge=0, le=10_000)
    exercises: list[Exercise] = Field(default_factory=list, max_length=60)


class Routine(RoutineInput):
    id: int


async def list_routines_for(conn: asyncpg.Connection, user_id: int) -> list[Routine]:
    rows = await conn.fetch(
        """
        SELECT id, name, notes, weekdays, target_minutes, paused, pause_note, position
        FROM routines
        WHERE user_id = $1 AND archived_at IS NULL
        ORDER BY position, id
        """,
        user_id,
    )
    exercises = await conn.fetch(
        """
        SELECT e.routine_id, e.name, e.catalog_id, e.sets, e.reps, e.load, e.rest_seconds, e.notes
        FROM routine_exercises e
        JOIN routines r ON r.id = e.routine_id
        WHERE r.user_id = $1 AND r.archived_at IS NULL
        ORDER BY e.position, e.id
        """,
        user_id,
    )
    by_routine: dict[int, list[Exercise]] = {}
    for row in exercises:
        fields = dict(row)
        by_routine.setdefault(fields.pop("routine_id"), []).append(Exercise(**fields))
    return [
        Routine.model_validate(
            {
                **dict(row),
                "weekdays": sorted(row["weekdays"]),
                "exercises": by_routine.get(row["id"], []),
            }
        )
        for row in rows
    ]


def check_catalog(routine: RoutineInput) -> None:
    """Refuse, as an invalid request (422), an exercise linked to an id the catalog lacks."""
    errors = [
        {
            "type": "value_error",
            "loc": ("body", "exercises", position, "catalog_id"),
            "msg": "Not an exercise of the catalog (GET /api/exercises)",
            "input": e.catalog_id,
        }
        for position, e in enumerate(routine.exercises)
        if e.catalog_id is not None and not in_catalog(e.catalog_id)
    ]
    if errors:
        raise RequestValidationError(errors)


async def _replace_exercises(
    conn: asyncpg.Connection, routine_id: int, exercises: list[Exercise]
) -> None:
    await conn.execute("DELETE FROM routine_exercises WHERE routine_id = $1", routine_id)
    await conn.executemany(
        """
        INSERT INTO routine_exercises
            (routine_id, position, name, catalog_id, sets, reps, load, rest_seconds, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        """,
        [
            (
                routine_id,
                position,
                e.name.strip(),
                e.catalog_id,
                e.sets,
                e.reps,
                e.load,
                e.rest_seconds,
                e.notes,
            )
            for position, e in enumerate(exercises)
        ],
    )


@router.get("/routines")
async def list_routines(user: CurrentUser, conn: ConnectionDep) -> list[Routine]:
    return await list_routines_for(conn, user.id)


@router.post("/routines", status_code=status.HTTP_201_CREATED)
async def create_routine(routine: RoutineInput, user: CurrentUser, conn: ConnectionDep) -> Routine:
    check_catalog(routine)
    async with conn.transaction():
        routine_id = await fetch_id(
            conn,
            """
            INSERT INTO routines (user_id, name, notes, weekdays, target_minutes, paused, pause_note, position)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING id
            """,
            user.id,
            routine.name.strip(),
            routine.notes,
            sorted(set(routine.weekdays)),
            routine.target_minutes,
            routine.paused,
            routine.pause_note,
            routine.position,
        )
        await _replace_exercises(conn, routine_id, routine.exercises)
    return Routine(id=routine_id, **routine.model_dump())


@router.put("/routines/{routine_id}")
async def update_routine(
    routine_id: RowId, routine: RoutineInput, user: CurrentUser, conn: ConnectionDep
) -> Routine:
    """Replace a routine and its list of exercises."""
    check_catalog(routine)
    async with conn.transaction():
        updated = await conn.fetchval(
            """
            UPDATE routines
            SET name = $3, notes = $4, weekdays = $5, target_minutes = $6, paused = $7,
                pause_note = $8, position = $9
            WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
            RETURNING id
            """,
            routine_id,
            user.id,
            routine.name.strip(),
            routine.notes,
            sorted(set(routine.weekdays)),
            routine.target_minutes,
            routine.paused,
            routine.pause_note,
            routine.position,
        )
        if updated is None:
            raise not_found("Routine")
        await _replace_exercises(conn, routine_id, routine.exercises)
    return Routine(id=routine_id, **routine.model_dump())


@router.delete("/routines/{routine_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_routine(routine_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a routine. The workouts done with it stay, with their own title."""
    deleted = await conn.fetchval(
        "DELETE FROM routines WHERE id = $1 AND user_id = $2 RETURNING id", routine_id, user.id
    )
    if deleted is None:
        raise not_found("Routine")


# Workouts ------------------------------------------------------------------------------------


class WorkoutSet(BaseModel):
    """One set done: of which exercise (by its name), how many reps and with how much load."""

    exercise: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    #: Null: not counted (a hold, a set by time).
    reps: int | None = Field(default=None, ge=0, le=1000)
    #: Null: no load (body weight, a band). Kept with two decimals, as it is stored.
    load_kg: (
        Annotated[float, Field(ge=0, le=9999.99), AfterValidator(lambda kg: round(kg, 2))] | None
    ) = None


#: Done as planned, adapted (done differently, e.g. lighter) or skipped.
WorkoutStatus = Literal["done", "adapted", "skipped"]


class WorkoutInput(BaseModel):
    #: The routine it followed, if any. Each routine is logged on its own.
    routine_id: int | None = None
    day: dt.date
    title: str = Field(min_length=1, max_length=120)
    status: WorkoutStatus = "done"
    minutes: int | None = Field(default=None, ge=0, le=1440)
    #: Perceived effort, 1 (very easy) to 10 (maximal).
    effort: int | None = Field(default=None, ge=1, le=10)
    #: Pain during or after, 0 (none) to 10.
    pain: int | None = Field(default=None, ge=0, le=10)
    notes: str = Field(default="", max_length=4000)
    #: The sets done, in order, by exercise. Optional: a workout can be logged without them. Like
    #: the rest of the workout, they are replaced whole: send them back when changing it.
    sets: list[WorkoutSet] = Field(default_factory=list, max_length=300)
    #: When it started and ended, if known (the guided workout knows both). Optional, with a time
    #: zone. Like the rest, replaced whole: send them back when changing the workout.
    started_at: AwareDatetime | None = None
    ended_at: AwareDatetime | None = None
    #: The key of one save, made by the client when the workout starts (the guided workout does)
    #: and sent with every attempt to save it: creating a workout with a key the person already
    #: has gives back that workout, unchanged, instead of writing another. Only read when
    #: creating; a change keeps the key the workout was saved with.
    client_key: uuid.UUID | None = None

    @model_validator(mode="after")
    def _times(self) -> Self:
        if self.started_at is not None and self.ended_at is not None:
            if self.ended_at < self.started_at:
                raise ValueError("ended_at cannot be before started_at")
            if self.minutes is None:
                # The minutes between them, unless they were given.
                worked = (self.ended_at - self.started_at).total_seconds() / 60
                self.minutes = min(1440, round(worked))
        return self


class Workout(WorkoutInput):
    id: int


async def workouts_between(
    conn: asyncpg.Connection, user_id: int, start: dt.date, end: dt.date
) -> list[Workout]:
    rows = await conn.fetch(
        """
        SELECT id, routine_id, day, title, status, minutes, effort, pain, notes, started_at,
               ended_at, client_key
        FROM workouts
        WHERE user_id = $1 AND day BETWEEN $2 AND $3
        ORDER BY day DESC, id DESC
        """,
        user_id,
        start,
        end,
    )
    sets = await conn.fetch(
        """
        SELECT s.workout_id, s.exercise, s.reps, s.load_kg::float8 AS load_kg
        FROM workout_sets s
        JOIN workouts w ON w.id = s.workout_id
        WHERE w.user_id = $1 AND w.day BETWEEN $2 AND $3
        ORDER BY s.workout_id, s.position, s.id
        """,
        user_id,
        start,
        end,
    )
    return _with_sets(rows, sets)


async def workout_by_key(
    conn: asyncpg.Connection, user_id: int, client_key: uuid.UUID
) -> Workout | None:
    """The person's workout saved with this key, if there is one."""
    rows = await conn.fetch(
        """
        SELECT id, routine_id, day, title, status, minutes, effort, pain, notes, started_at,
               ended_at, client_key
        FROM workouts
        WHERE user_id = $1 AND client_key = $2
        """,
        user_id,
        client_key,
    )
    sets = await conn.fetch(
        """
        SELECT s.workout_id, s.exercise, s.reps, s.load_kg::float8 AS load_kg
        FROM workout_sets s
        JOIN workouts w ON w.id = s.workout_id
        WHERE w.user_id = $1 AND w.client_key = $2
        ORDER BY s.workout_id, s.position, s.id
        """,
        user_id,
        client_key,
    )
    return next(iter(_with_sets(rows, sets)), None)


def _with_sets(rows: list[asyncpg.Record], sets: list[asyncpg.Record]) -> list[Workout]:
    by_workout: dict[int, list[WorkoutSet]] = {}
    for row in sets:
        fields = dict(row)
        by_workout.setdefault(fields.pop("workout_id"), []).append(WorkoutSet(**fields))
    return [Workout(**dict(row), sets=by_workout.get(row["id"], [])) for row in rows]


async def replace_sets(conn: asyncpg.Connection, workout_id: int, sets: list[WorkoutSet]) -> None:
    await conn.execute("DELETE FROM workout_sets WHERE workout_id = $1", workout_id)
    await conn.executemany(
        """
        INSERT INTO workout_sets (workout_id, position, exercise, reps, load_kg)
        VALUES ($1, $2, $3, $4, $5)
        """,
        [(workout_id, position, s.exercise, s.reps, s.load_kg) for position, s in enumerate(sets)],
    )


async def _check_routine(conn: asyncpg.Connection, user_id: int, routine_id: int | None) -> None:
    if routine_id is None:
        return
    owned = await conn.fetchval(
        "SELECT id FROM routines WHERE id = $1 AND user_id = $2", routine_id, user_id
    )
    if owned is None:
        raise not_found("Routine")


@router.get("/workouts")
async def list_workouts(
    user: CurrentUser,
    conn: ConnectionDep,
    start: Annotated[dt.date, Query(description="First day, inclusive.")],
    end: Annotated[dt.date, Query(description="Last day, inclusive.")],
) -> list[Workout]:
    """Workouts in the range, newest first."""
    return await workouts_between(conn, user.id, start, end)


@router.post(
    "/workouts",
    status_code=status.HTTP_201_CREATED,
    responses={200: {"model": Workout, "description": "Already saved with this `client_key`."}},
)
async def create_workout(
    workout: WorkoutInput, user: CurrentUser, conn: ConnectionDep, response: Response
) -> Workout:
    """Log a workout. With a `client_key` the person already saved, it answers 200 with that
    workout as it is, and writes nothing."""
    saved, created = await save_workout(conn, user.id, workout)
    if not created:
        response.status_code = status.HTTP_200_OK
    return saved


async def save_workout(
    conn: asyncpg.Connection, user_id: int, workout: WorkoutInput
) -> tuple[Workout, bool]:
    """Write a workout, or find the one saved with its key: the workout and whether it is new.

    Two saves with one key at the same time are kept apart by the unique index on the person and
    the key: the second insert waits for the first to commit, then writes nothing and reads it.
    """
    await _check_routine(conn, user_id, workout.routine_id)
    while True:
        async with conn.transaction():
            workout_id = await conn.fetchval(
                """
                INSERT INTO workouts (
                    user_id, routine_id, day, title, status, minutes, effort, pain, notes,
                    started_at, ended_at, client_key
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                ON CONFLICT (user_id, client_key) WHERE client_key IS NOT NULL DO NOTHING
                RETURNING id
                """,
                user_id,
                workout.routine_id,
                workout.day,
                workout.title.strip(),
                workout.status,
                workout.minutes,
                workout.effort,
                workout.pain,
                workout.notes,
                workout.started_at,
                workout.ended_at,
                workout.client_key,
            )
            if workout_id is not None:
                await replace_sets(conn, workout_id, workout.sets)
                return Workout(id=workout_id, **workout.model_dump()), True
        if workout.client_key is None:  # Only a key can collide.
            raise RuntimeError("A workout without a key was not written")
        existing = await workout_by_key(conn, user_id, workout.client_key)
        if existing is not None:
            return existing, False
        # Deleted between the two statements: write it after all.


@router.put("/workouts/{workout_id}")
async def update_workout(
    workout_id: RowId, workout: WorkoutInput, user: CurrentUser, conn: ConnectionDep
) -> Workout:
    """Replace a workout and its sets."""
    await _check_routine(conn, user.id, workout.routine_id)
    async with conn.transaction():
        updated = await conn.fetchrow(
            """
            UPDATE workouts
            SET routine_id = $3, day = $4, title = $5, status = $6, minutes = $7, effort = $8,
                pain = $9, notes = $10, started_at = $11, ended_at = $12
            WHERE id = $1 AND user_id = $2
            RETURNING client_key
            """,
            workout_id,
            user.id,
            workout.routine_id,
            workout.day,
            workout.title.strip(),
            workout.status,
            workout.minutes,
            workout.effort,
            workout.pain,
            workout.notes,
            workout.started_at,
            workout.ended_at,
        )
        if updated is None:
            raise not_found("Workout")
        await replace_sets(conn, workout_id, workout.sets)
    fields = workout.model_dump() | {"client_key": updated["client_key"]}
    return Workout(id=workout_id, **fields)


@router.delete("/workouts/{workout_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workout(workout_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a workout and the sets done in it."""
    deleted = await conn.fetchval(
        "DELETE FROM workouts WHERE id = $1 AND user_id = $2 RETURNING id", workout_id, user.id
    )
    if deleted is None:
        raise not_found("Workout")


# Progress per exercise -----------------------------------------------------------------------


class SetSummary(BaseModel):
    reps: int | None
    load_kg: float | None


class LastSession(BaseModel):
    day: dt.date
    #: Its sets of this exercise, in order.
    sets: list[SetSummary]


class LoadPoint(BaseModel):
    day: dt.date
    #: The heaviest set of the session.
    load_kg: float


class ExerciseProgress(BaseModel):
    #: The exercise's name in the routine.
    exercise: str
    #: The most recent workout with sets of this exercise; null if there is none.
    last: LastSession | None
    #: One point per session with a load, oldest first; empty without history.
    history: list[LoadPoint]


@router.get("/routines/{routine_id}/progress")
async def routine_progress(
    routine_id: RowId, user: CurrentUser, conn: ConnectionDep
) -> list[ExerciseProgress]:
    """How each exercise of the routine has gone, in the routine's order.

    An exercise is followed by its name (ignoring case and spaces) in every workout, whichever
    routine it was logged with. This only reports what was done: it suggests no higher load.
    """
    owned = await conn.fetchval(
        "SELECT id FROM routines WHERE id = $1 AND user_id = $2 AND archived_at IS NULL",
        routine_id,
        user.id,
    )
    if owned is None:
        raise not_found("Routine")
    names = await conn.fetch(
        "SELECT name FROM routine_exercises WHERE routine_id = $1 ORDER BY position, id",
        routine_id,
    )
    # Filtered by name here, not in SQL: PostgreSQL's lower case depends on the server's locale.
    rows = await conn.fetch(
        """
        SELECT w.id AS workout_id, w.day, s.exercise, s.reps, s.load_kg::float8 AS load_kg
        FROM workout_sets s
        JOIN workouts w ON w.id = s.workout_id
        WHERE w.user_id = $1
        ORDER BY w.day, w.id, s.position, s.id
        """,
        user.id,
    )
    sessions = sessions_by_exercise(SetDone(**dict(row)) for row in rows)
    progress: list[ExerciseProgress] = []
    for row in names:
        done = sessions.get(exercise_key(row["name"]), [])
        last = done[-1] if done else None
        progress.append(
            ExerciseProgress(
                exercise=row["name"],
                last=None
                if last is None
                else LastSession(
                    day=last.day,
                    sets=[SetSummary(reps=reps, load_kg=load) for reps, load in last.sets],
                ),
                history=[LoadPoint(day=day, load_kg=load) for day, load in load_history(done)],
            )
        )
    return progress


# Body measurements ---------------------------------------------------------------------------


class MeasurementInput(BaseModel):
    weight_kg: float | None = Field(default=None, gt=0, lt=500)
    waist_cm: float | None = Field(default=None, gt=0, lt=300)
    note: str = Field(default="", max_length=500)


class Measurement(MeasurementInput):
    day: dt.date


async def latest_weight(conn: asyncpg.Connection, user_id: int) -> Measurement | None:
    row = await conn.fetchrow(
        """
        SELECT day, weight_kg, waist_cm, note FROM body_measurements
        WHERE user_id = $1 AND weight_kg IS NOT NULL
        ORDER BY day DESC LIMIT 1
        """,
        user_id,
    )
    return Measurement(**dict(row)) if row else None


@router.get("/measurements")
async def list_measurements(user: CurrentUser, conn: ConnectionDep) -> list[Measurement]:
    """Every measurement, oldest first."""
    rows = await conn.fetch(
        "SELECT day, weight_kg, waist_cm, note FROM body_measurements WHERE user_id = $1 ORDER BY day",
        user.id,
    )
    return [Measurement(**dict(row)) for row in rows]


@router.put("/measurements/{day}")
async def save_measurement(
    day: dt.date, measurement: MeasurementInput, user: CurrentUser, conn: ConnectionDep
) -> Measurement:
    """Record or correct the measurement of a day (one per day)."""
    if measurement.weight_kg is None and measurement.waist_cm is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Give a weight or a waist.")
    await conn.execute(
        """
        INSERT INTO body_measurements (user_id, day, weight_kg, waist_cm, note)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (user_id, day) DO UPDATE
        SET weight_kg = EXCLUDED.weight_kg, waist_cm = EXCLUDED.waist_cm, note = EXCLUDED.note
        """,
        user.id,
        day,
        measurement.weight_kg,
        measurement.waist_cm,
        measurement.note,
    )
    return Measurement(day=day, **measurement.model_dump())


@router.delete("/measurements/{day}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_measurement(day: dt.date, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM body_measurements WHERE user_id = $1 AND day = $2 RETURNING id", user.id, day
    )
    if deleted is None:
        raise not_found("Measurement")
