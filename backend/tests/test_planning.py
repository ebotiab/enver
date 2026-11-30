"""Which months a fixed expense falls in, without a database."""

import datetime as dt

from enver.planning import falls_in, monthly_needed, months_until


def test_a_monthly_one_falls_in_every_month_from_its_start() -> None:
    assert [falls_in("monthly", "2026-03", None, month) for month in ("2026-02", "2026-03")] == [
        False,
        True,
    ]
    assert falls_in("monthly", "2026-03", None, "2026-04")
    assert falls_in("monthly", "2026-03", None, "2031-01")


def test_nothing_falls_after_the_last_month() -> None:
    assert falls_in("monthly", "2026-03", "2026-06", "2026-06")
    assert not falls_in("monthly", "2026-03", "2026-06", "2026-07")
    assert not falls_in("yearly", "2026-03", "2027-02", "2027-03")


def test_a_yearly_one_falls_only_in_its_month_each_year() -> None:
    months = [f"2027-{number:02}" for number in range(1, 13)]
    assert [month for month in months if falls_in("yearly", "2026-03", None, month)] == ["2027-03"]
    assert falls_in("yearly", "2026-03", None, "2026-03")
    assert not falls_in("yearly", "2026-03", None, "2025-03")
    assert falls_in("yearly", "2026-03", "2028-03", "2028-03")


def test_the_months_left_count_this_month_and_the_goals_month() -> None:
    today = dt.date(2026, 11, 30)
    assert months_until(today, dt.date(2026, 11, 30)) == 1
    assert months_until(today, dt.date(2026, 12, 1)) == 2
    assert months_until(today, dt.date(2027, 5, 31)) == 7
    # A date that has passed leaves no month to save in.
    assert months_until(today, dt.date(2026, 11, 29)) is None


def test_what_to_save_each_month_rounds_up_to_the_cent() -> None:
    assert monthly_needed(100_000, 4) == 25_000
    assert monthly_needed(100_001, 4) == 25_001
    assert monthly_needed(0, 4) is None
    assert monthly_needed(100_000, None) is None
