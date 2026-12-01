"""How an exercise has gone: its last session and how its load moved, from the sets done. Pure code.

An exercise is followed by its name, ignoring case and spaces, across routines: the same press in
two routines is one history. Nothing here suggests more than what was done: the visor offers the
last session's load, never a higher one.
"""

import datetime as dt
from collections.abc import Iterable
from dataclasses import dataclass, field


def exercise_key(name: str) -> str:
    """A name as it is followed: in lower case, with single spaces."""
    return " ".join(name.lower().split())


@dataclass(frozen=True)
class SetDone:
    """One set of a workout, as stored."""

    workout_id: int
    day: dt.date
    exercise: str
    reps: int | None
    load_kg: float | None


@dataclass
class Session:
    """The sets of one exercise in one workout, in their order."""

    day: dt.date
    sets: list[tuple[int | None, float | None]] = field(default_factory=list)

    @property
    def top_load(self) -> float | None:
        """The heaviest set, or None when no set carried a load."""
        loads = [load for _, load in self.sets if load is not None]
        return max(loads) if loads else None


def sessions_by_exercise(rows: Iterable[SetDone]) -> dict[str, list[Session]]:
    """Each exercise's sessions, oldest first. `rows` come ordered by day, workout and position."""
    sessions: dict[str, dict[int, Session]] = {}
    for row in rows:
        by_workout = sessions.setdefault(exercise_key(row.exercise), {})
        session = by_workout.setdefault(row.workout_id, Session(day=row.day))
        session.sets.append((row.reps, row.load_kg))
    return {
        key: sorted(by_workout.values(), key=lambda session: session.day)
        for key, by_workout in sessions.items()
    }


def load_history(sessions: list[Session]) -> list[tuple[dt.date, float]]:
    """One point per session with a load: its heaviest set, oldest first."""
    return [(session.day, top) for session in sessions if (top := session.top_load) is not None]
