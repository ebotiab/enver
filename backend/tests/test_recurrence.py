"""When the next occurrence of a repeating task falls, without a database."""

import datetime as dt

from enver.recurrence import next_due


def d(text: str) -> dt.date:
    return dt.date.fromisoformat(text)


def test_a_weekly_task_comes_back_seven_days_later() -> None:
    assert next_due(d("2026-11-30"), "weekly", 30) == d("2026-12-07")
    assert next_due(d("2026-12-28"), "weekly", 28) == d("2027-01-04")
    # Across the clock change: days, not hours.
    assert next_due(d("2026-10-22"), "weekly", 22) == d("2026-10-29")


def test_a_monthly_task_of_the_31st_falls_on_the_last_day_of_shorter_months() -> None:
    assert next_due(d("2027-01-31"), "monthly", 31) == d("2027-02-28")
    # Back to the 31st when the month has one: the day it was set for is kept.
    assert next_due(d("2027-02-28"), "monthly", 31) == d("2027-03-31")
    assert next_due(d("2027-03-31"), "monthly", 31) == d("2027-04-30")
    assert next_due(d("2028-01-31"), "monthly", 31) == d("2028-02-29")
    assert next_due(d("2026-12-31"), "monthly", 31) == d("2027-01-31")
    assert next_due(d("2026-11-15"), "monthly", 15) == d("2026-12-15")


def test_a_yearly_task_of_the_29th_of_february_falls_on_the_28th_in_other_years() -> None:
    assert next_due(d("2028-02-29"), "yearly", 29) == d("2029-02-28")
    assert next_due(d("2031-02-28"), "yearly", 29) == d("2032-02-29")
    assert next_due(d("2026-12-01"), "yearly", 1) == d("2027-12-01")
