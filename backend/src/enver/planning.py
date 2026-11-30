"""The financial plan's rules, pure code: which months a recurring amount falls in.

A month is the string `YYYY-MM`, which sorts like the months it names.
"""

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
