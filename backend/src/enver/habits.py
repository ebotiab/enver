"""A habit's streaks. Pure code: the routes use it.

A habit is due on some weekdays (every day unless it says otherwise). Its streak is how many of
the days it was due, in a row, it was ticked:

- a day it was due and was not ticked breaks the streak;
- today, not ticked yet, does not break it: the day is not over;
- days it is not due neither break nor count, and a tick on one of them is not part of a streak.

The weekdays are the habit's current ones over its whole history: changing them recounts it.
"""

import datetime as dt
from dataclasses import dataclass

#: ISO weekdays, 1 Monday … 7 Sunday.
EVERY_DAY = frozenset(range(1, 8))


@dataclass(frozen=True)
class Streaks:
    #: Due days in a row ticked up to today (or yesterday, while today is not ticked yet).
    current: int
    #: The longest run ever, the current one included.
    best: int


def _due_between(start: dt.date, end: dt.date, weekdays: frozenset[int]) -> int:
    """How many due days fall strictly between `start` and `end`."""
    days = (end - start).days - 1
    if days <= 0:
        return 0
    weeks, rest = divmod(days, 7)
    first = start + dt.timedelta(days=1)
    partial = sum((first + dt.timedelta(days=n)).isoweekday() in weekdays for n in range(rest))
    return weeks * len(weekdays) + partial


def streaks(checks: set[dt.date], weekdays: frozenset[int], today: dt.date) -> Streaks:
    """The current and best streak of a habit ticked on `checks`, due on `weekdays`.

    It goes from tick to tick, not day by day, so a tick dated long ago costs nothing.
    """
    due = sorted(day for day in checks if day <= today and day.isoweekday() in weekdays)
    if not due:
        return Streaks(current=0, best=0)
    best = run = 0
    previous: dt.date | None = None
    for day in due:
        if previous is not None and _due_between(previous, day, weekdays) > 0:
            run = 0
        run += 1
        best = max(best, run)
        previous = day
    # Today itself, not ticked yet, does not break it: only the due days before it do.
    current = run if _due_between(due[-1], today, weekdays) == 0 else 0
    return Streaks(current=current, best=best)
