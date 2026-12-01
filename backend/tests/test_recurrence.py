"""When the next occurrence of a repeating task falls, without a database."""

import datetime as dt

from enver.recurrence import is_occurrence, next_due, occurrences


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


# Events: every occurrence of a series between two days --------------------------------------


def test_a_weekly_event_falls_every_seven_days_in_the_range() -> None:
    days = occurrences(d("2026-03-23"), "weekly", None, d("2026-03-25"), d("2026-04-12"))
    assert days == [d("2026-03-30"), d("2026-04-06")]
    # Not before it starts, and not after its last day.
    assert occurrences(d("2026-03-23"), "weekly", None, d("2026-03-01"), d("2026-03-23")) == [
        d("2026-03-23")
    ]
    until = d("2026-04-01")
    assert occurrences(d("2026-03-23"), "weekly", until, d("2026-03-01"), d("2026-12-31")) == [
        d("2026-03-23"),
        d("2026-03-30"),
    ]


def test_a_monthly_event_of_the_31st_falls_on_the_last_day_of_shorter_months() -> None:
    days = occurrences(d("2027-01-31"), "monthly", None, d("2027-02-01"), d("2027-04-30"))
    assert days == [d("2027-02-28"), d("2027-03-31"), d("2027-04-30")]
    birthday = occurrences(d("2028-02-29"), "yearly", None, d("2029-01-01"), d("2032-12-31"))
    assert birthday == [d("2029-02-28"), d("2030-02-28"), d("2031-02-28"), d("2032-02-29")]


def test_an_event_of_several_days_is_there_while_any_of_them_is_in_the_range() -> None:
    # A weekend away every month: from the 30th to the 1st of the next.
    days = occurrences(d("2026-10-30"), "monthly", None, d("2026-12-01"), d("2026-12-01"), span=2)
    assert days == [d("2026-11-30")]


def test_a_long_series_starts_counting_near_the_range() -> None:
    # Far from its start, it still answers at once and right.
    days = occurrences(d("2000-01-03"), "weekly", None, d("2026-11-30"), d("2026-12-06"))
    assert days == [d("2026-11-30")]
    assert occurrences(d("2000-01-31"), "monthly", None, d("2026-02-01"), d("2026-02-28")) == [
        d("2026-02-28")
    ]


def test_it_knows_which_days_belong_to_a_series() -> None:
    assert is_occurrence(d("2027-01-31"), "monthly", None, d("2027-02-28"))
    assert not is_occurrence(d("2027-01-31"), "monthly", None, d("2027-02-27"))
    assert not is_occurrence(d("2026-03-23"), "weekly", d("2026-03-29"), d("2026-03-30"))
    assert not is_occurrence(d("2026-03-23"), "weekly", None, d("2026-03-16"))


def test_a_series_near_the_end_of_the_calendar_just_stops() -> None:
    last = dt.date.max
    assert occurrences(d("9999-12-01"), "weekly", None, d("9999-12-01"), last) == [
        d("9999-12-01"),
        d("9999-12-08"),
        d("9999-12-15"),
        d("9999-12-22"),
        d("9999-12-29"),
    ]
    assert occurrences(d("9998-03-01"), "yearly", None, d("9999-01-01"), last) == [d("9999-03-01")]
