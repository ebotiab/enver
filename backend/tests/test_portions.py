"""The suggested serving size from the profile (issue 10), pure code: `portions.py`."""

from decimal import Decimal

from enver.portions import REFERENCE_KCAL, age_on, suggest


def test_the_suggestion_follows_mifflin_st_jeor_times_activity_against_2000_kcal() -> None:
    # 10*70 + 6.25*175 - 5*30 + 5 = 1648.75 kcal at rest; * 1.55 = 2555.6 kcal a day.
    suggestion = suggest(weight_kg=70, height_cm=175, age=30, sex="male", activity="moderate")
    assert suggestion.resting_kcal == 1649
    assert suggestion.daily_kcal == 2556
    # 2556 / 2000 = 1.278, rounded to a tenth.
    assert suggestion.factor == Decimal("1.3")
    assert suggestion.missing == []
    assert REFERENCE_KCAL == 2000


def test_sex_changes_the_constant_of_the_formula() -> None:
    # 10*60 + 6.25*165 - 5*40 - 161 = 1270.25 at rest; * 1.2 = 1524.3; / 2000 = 0.76.
    suggestion = suggest(weight_kg=60, height_cm=165, age=40, sex="female", activity="sedentary")
    assert suggestion.daily_kcal == 1524
    assert suggestion.factor == Decimal("0.8")


def test_a_suggestion_needs_every_piece_and_says_which_are_missing() -> None:
    suggestion = suggest(weight_kg=None, height_cm=175, age=None, sex=None, activity="light")
    assert suggestion.factor is None
    assert suggestion.daily_kcal is None
    assert suggestion.missing == ["weight", "birth_year", "sex"]


def test_the_formula_is_for_adults_only() -> None:
    suggestion = suggest(weight_kg=70, height_cm=175, age=16, sex="male", activity="moderate")
    assert suggestion.factor is None
    assert suggestion.under_18 is True
    assert suggestion.missing == []


def test_the_suggestion_stays_within_half_and_double_a_serving() -> None:
    big = suggest(weight_kg=150, height_cm=200, age=20, sex="male", activity="very_active")
    assert big.factor == Decimal("2.0")
    small = suggest(weight_kg=35, height_cm=140, age=90, sex="female", activity="sedentary")
    assert small.factor == Decimal("0.5")


def test_age_is_counted_from_the_year_of_birth() -> None:
    assert age_on(2026, 1990) == 36
    assert age_on(2026, None) is None
