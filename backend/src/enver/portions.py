"""How big one person's serving is: a factor suggested from the profile, pure code.

A recipe's quantities are for one serving, and a serving is taken to be the share of a reference
adult who eats about 2,000 kcal a day (the reference intake that food labels use in the EU). The
suggestion compares the person's estimated daily energy with that reference:

- energy at rest by the Mifflin-St Jeor equation: 10 * weight (kg) + 6.25 * height (cm)
  - 5 * age (years), plus 5 for men or minus 161 for women;
- times the usual factor of the activity level, from 1.2 (sedentary) to 1.9 (very active);
- divided by 2,000, rounded to a tenth and kept between half a serving and two.

It is guidance, not medical advice: the API only suggests it. The factor that counts is the one
the person saves in their profile, and nothing changes it by itself.
"""

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

Sex = Literal["female", "male"]
Activity = Literal["sedentary", "light", "moderate", "active", "very_active"]
#: The data a suggestion needs, by the name the visor shows it under.
Missing = Literal["weight", "height", "birth_year", "sex", "activity_level"]

#: The daily energy a recipe's serving is taken to be the share of.
REFERENCE_KCAL = 2000
#: The usual multipliers of energy at rest by activity level.
ACTIVITY_FACTORS: dict[Activity, Decimal] = {
    "sedentary": Decimal("1.2"),
    "light": Decimal("1.375"),
    "moderate": Decimal("1.55"),
    "active": Decimal("1.725"),
    "very_active": Decimal("1.9"),
}
SEX_CONSTANTS: dict[Sex, Decimal] = {"male": Decimal(5), "female": Decimal(-161)}
#: The suggestion never goes below half a serving or above two.
SUGGESTED_MIN = Decimal("0.5")
SUGGESTED_MAX = Decimal("2.0")
#: The formula is meant for adults.
ADULT_AGE = 18


@dataclass(frozen=True)
class Suggestion:
    #: The suggested factor; None when something is missing or the person is under 18.
    factor: Decimal | None
    resting_kcal: int | None
    daily_kcal: int | None
    missing: list[Missing] = field(default_factory=list)
    under_18: bool = False


def age_on(year: int, birth_year: int | None) -> int | None:
    """The age reached in `year`: a year either way is a few kcal, not worth a birth date."""
    return None if birth_year is None else year - birth_year


def _whole(value: Decimal) -> int:
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def suggest(
    *,
    weight_kg: float | Decimal | None,
    height_cm: float | Decimal | None,
    age: int | None,
    sex: Sex | None,
    activity: Activity | None,
) -> Suggestion:
    """The factor the profile suggests, or what is missing to suggest one."""
    missing: list[Missing] = []
    if weight_kg is None:
        missing.append("weight")
    if height_cm is None:
        missing.append("height")
    if age is None:
        missing.append("birth_year")
    if sex is None:
        missing.append("sex")
    if activity is None:
        missing.append("activity_level")
    if weight_kg is None or height_cm is None or age is None or sex is None or activity is None:
        return Suggestion(factor=None, resting_kcal=None, daily_kcal=None, missing=missing)
    if age < ADULT_AGE:
        return Suggestion(factor=None, resting_kcal=None, daily_kcal=None, under_18=True)
    resting = (
        10 * Decimal(str(weight_kg))
        + Decimal("6.25") * Decimal(str(height_cm))
        - 5 * age
        + SEX_CONSTANTS[sex]
    )
    daily = resting * ACTIVITY_FACTORS[activity]
    factor = (daily / REFERENCE_KCAL).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    return Suggestion(
        factor=min(max(factor, SUGGESTED_MIN), SUGGESTED_MAX),
        resting_kcal=_whole(resting),
        daily_kcal=_whole(daily),
    )
