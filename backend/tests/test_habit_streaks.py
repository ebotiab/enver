"""A habit's current and best streak, without a database."""

import datetime as dt

from enver.habits import EVERY_DAY, Streaks, streaks

TODAY = dt.date(2026, 12, 2)  # a Wednesday


def ago(*days: int) -> set[dt.date]:
    return {TODAY - dt.timedelta(days=n) for n in days}


def test_a_habit_never_ticked_has_no_streak() -> None:
    assert streaks(set(), EVERY_DAY, TODAY) == Streaks(current=0, best=0)


def test_consecutive_days_make_the_streak_and_today_counts_when_ticked() -> None:
    assert streaks(ago(0, 1, 2), EVERY_DAY, TODAY) == Streaks(current=3, best=3)


def test_today_not_ticked_yet_does_not_break_the_streak() -> None:
    assert streaks(ago(1, 2, 3), EVERY_DAY, TODAY) == Streaks(current=3, best=3)


def test_a_day_that_was_due_and_missed_breaks_the_streak() -> None:
    # Yesterday was missed: the run before it is the best, the current one is over.
    assert streaks(ago(2, 3, 4, 5), EVERY_DAY, TODAY) == Streaks(current=0, best=4)
    # Missed three days ago, ticked since.
    assert streaks(ago(0, 1, 2, 4, 5, 6, 7), EVERY_DAY, TODAY) == Streaks(current=3, best=4)


def test_days_that_are_not_due_neither_break_nor_count() -> None:
    # Monday, Wednesday and Friday. Today is Wednesday (not ticked yet), Monday the 30th was
    # ticked, and so were Friday the 27th and Wednesday the 25th: Tuesday and the weekend are
    # not due, so the streak runs over them.
    mon_wed_fri = frozenset({1, 3, 5})
    checks = {dt.date(2026, 11, 30), dt.date(2026, 11, 27), dt.date(2026, 11, 25)}
    assert streaks(checks, mon_wed_fri, TODAY) == Streaks(current=3, best=3)
    # Monday the 23rd was due and missed: it breaks the run before it.
    checks |= {dt.date(2026, 11, 20), dt.date(2026, 11, 18)}
    assert streaks(checks, mon_wed_fri, TODAY) == Streaks(current=3, best=3)


def test_a_tick_on_a_day_that_is_not_due_does_not_count() -> None:
    weekdays_only = frozenset({1, 2, 3, 4, 5})
    # Saturday the 28th and Sunday the 29th ticked, nothing else.
    checks = {dt.date(2026, 11, 28), dt.date(2026, 11, 29)}
    assert streaks(checks, weekdays_only, TODAY) == Streaks(current=0, best=0)


def test_ticks_after_today_are_ignored() -> None:
    assert streaks(ago(0, -1, -2), EVERY_DAY, TODAY) == Streaks(current=1, best=1)


def test_the_best_streak_can_be_the_current_one_or_an_old_one() -> None:
    old = {TODAY - dt.timedelta(days=n) for n in range(30, 40)}  # ten days in a row, long ago
    assert streaks(old | ago(0, 1), EVERY_DAY, TODAY) == Streaks(current=2, best=10)


def test_a_tick_dated_long_ago_is_counted_without_walking_every_day() -> None:
    assert streaks({dt.date(1, 1, 1)} | ago(0, 1), EVERY_DAY, TODAY) == Streaks(current=2, best=2)
    # A long gap only of days that are not due does not break it: Sundays only, weeks apart.
    sundays = {dt.date(2026, 11, 29), dt.date(2026, 11, 22), dt.date(2026, 11, 15)}
    assert streaks(sundays, frozenset({7}), TODAY) == Streaks(current=3, best=3)
