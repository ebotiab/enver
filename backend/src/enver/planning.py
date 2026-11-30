"""The financial plan's rules, pure code: which months a recurring amount falls in, and what a
savings goal asks for each month.

A month is the string `YYYY-MM`, which sorts like the months it names.
"""

import datetime as dt
from typing import Literal

Frequency = Literal["monthly", "yearly"]


def falls_in(frequency: Frequency, start: str, end: str | None, month: str) -> bool:
    """Whether something that starts in `start` and stops after `end` (if any) falls in `month`.

    A monthly one falls in every month from `start` to `end`; a yearly one only in the month of
    the year it started (one starting in March 2026 falls in March 2026, March 2027…).
    """
    if month < start or (end is not None and month > end):
        return False
    return frequency == "monthly" or month[5:] == start[5:]


def months_until(today: dt.date, day: dt.date) -> int | None:
    """The months to save in before `day`: this month, `day`'s and those between; none if past."""
    if day < today:
        return None
    return (day.year - today.year) * 12 + day.month - today.month + 1


def monthly_needed(remaining_cents: int, months: int | None) -> int | None:
    """What to put aside each month to save `remaining_cents` in `months`, rounded up."""
    if remaining_cents <= 0 or not months:
        return None
    return -(-remaining_cents // months)
