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


def streaks(checks: set[dt.date], weekdays: frozenset[int], today: dt.date) -> Streaks:
    """The current and best streak of a habit ticked on `checks`, due on `weekdays`."""
    due = {day for day in checks if day <= today and day.isoweekday() in weekdays}
    if not due:
        return Streaks(current=0, best=0)
    best = run = 0
    day = min(due)
    while day <= today:
        if day.isoweekday() in weekdays:
            if day in due:
                run += 1
                best = max(best, run)
            elif day != today:
                run = 0
        day += dt.timedelta(days=1)
    return Streaks(current=run, best=best)
