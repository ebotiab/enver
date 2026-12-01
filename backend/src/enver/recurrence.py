"""When repeating tasks and events fall. Pure code: the routes use it.

A task repeats every week, month or year from its due date, and an event from its first day.
Monthly and yearly ones keep the day of the month they were set for: one of the 31st falls on the
last day of a shorter month and comes back to the 31st in the months that have one, and one of
29 February falls on the 28th in the years without it. Dates and local times only: a series
keeps its hour across a change of clocks because nothing here is an instant.
"""

import calendar
import datetime as dt
from typing import Literal

type Repeat = Literal["weekly", "monthly", "yearly"]


def _on(year: int, month: int, day: int) -> dt.date:
    """`day` of that month, or its last day when the month is shorter."""
    return dt.date(year, month, min(day, calendar.monthrange(year, month)[1]))


def next_due(due: dt.date, repeat: Repeat, day: int) -> dt.date:
    """The occurrence after the one due on `due`; `day` is the day of the month it repeats on."""
    match repeat:
        case "weekly":
            return due + dt.timedelta(days=7)
        case "monthly":
            year, month = divmod(due.year * 12 + due.month, 12)  # the month after, 0-based
            return _on(year, month + 1, day)
        case "yearly":
            return _on(due.year + 1, due.month, day)


def _nth(start: dt.date, repeat: Repeat, n: int) -> dt.date:
    """The `n`th occurrence (0 is `start`) of a series that keeps `start`'s day of the month."""
    match repeat:
        case "weekly":
            return start + dt.timedelta(weeks=n)
        case "monthly":
            year, month = divmod(start.year * 12 + start.month - 1 + n, 12)
            return _on(year, month + 1, start.day)
        case "yearly":
            return _on(start.year + n, start.month, start.day)


def _first_index(start: dt.date, repeat: Repeat, day: dt.date) -> int:
    """An index whose occurrence is on or before `day` (or 0): where to start counting."""
    if day <= start:
        return 0
    match repeat:
        case "weekly":
            return (day - start).days // 7
        case "monthly":
            return max(0, (day.year - start.year) * 12 + day.month - start.month - 1)
        case "yearly":
            return max(0, day.year - start.year - 1)


def occurrences(
    start: dt.date,
    repeat: Repeat,
    until: dt.date | None,
    first: dt.date,
    last: dt.date,
    span: int = 0,
) -> list[dt.date]:
    """The days a series starts on with at least one day in [first, last].

    `start` is its first occurrence and `until` the last day one may start (none: forever).
    Each lasts `span` days after the one it starts on, as a weekend away does.
    """
    days = []
    end = last if until is None else min(last, until)
    # The earliest day an occurrence can start and still reach `first`.
    earliest = first - dt.timedelta(days=span)
    n = _first_index(start, repeat, earliest)
    while True:
        try:
            day = _nth(start, repeat, n)
        except OverflowError, ValueError:  # past the last day a date can hold
            break
        if day > end:
            break
        if day >= earliest:
            days.append(day)
        n += 1
    return days


def is_occurrence(start: dt.date, repeat: Repeat, until: dt.date | None, day: dt.date) -> bool:
    """Whether a series has an occurrence that starts on `day`."""
    return day in occurrences(start, repeat, until, day, day)
