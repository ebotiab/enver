"""When the next occurrence of a repeating task falls. Pure code: the routes use it.

A task repeats every week, month or year from its due date. Monthly and yearly ones keep the day
of the month they were set for (`day`): a task of the 31st falls on the last day of a shorter
month and comes back to the 31st in the months that have one, and one of 29 February falls on
the 28th in the years without it.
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
