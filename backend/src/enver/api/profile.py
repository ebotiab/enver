"""The signed-in person's settings: name, time zone, currency, goals, the size of their serving,
notes for assistants and the optional modules they use."""

import datetime as dt
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import asyncpg
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..auth.deps import CurrentUser
from ..defaults import DEFAULT_CATEGORIES, DEFAULT_INCOME_CATEGORIES
from ..portions import REFERENCE_KCAL, Activity, Missing, Sex, age_on, suggest
from .deps import ConnectionDep

router = APIRouter(prefix="/profile", tags=["profile"])


class DayRoutine(BaseModel):
    """The hours of a working day, Monday to Friday. Local times; `null`, not set.

    With a meal's hour set, Hoy places that meal at it on a working day; without, at a rough
    hour as before.
    """

    model_config = ConfigDict(extra="forbid")

    wake_up: dt.time | None = None
    breakfast: dt.time | None = None
    lunch: dt.time | None = None
    snack: dt.time | None = None
    dinner: dt.time | None = None
    bed: dt.time | None = None


class ProfileInput(BaseModel):
    display_name: str = Field(default="", max_length=80)
    #: IANA time zone, e.g. `Europe/Madrid`. "Today" is computed in it.
    timezone: str | None = Field(default=None, max_length=64)
    currency: str = Field(default="EUR", pattern="^[A-Z]{3}$")
    height_cm: float | None = Field(default=None, gt=0, lt=300)
    target_weight_kg: float | None = Field(default=None, gt=0, lt=500)
    #: Optional, with height and the last weight: what a serving's size is suggested from
    #: (`GET /api/profile/portion`). Guidance, not medical advice.
    birth_year: int | None = Field(default=None, ge=1900)
    sex: Sex | None = None
    activity_level: Activity | None = None
    #: How much of a recipe's serving the person eats: planning a meal for one starts with this
    #: many servings. Only the person changes it (a `PUT` replaces it: send back what `GET` gave);
    #: the suggestion never does.
    #: One decimal at most, as a meal's servings keep.
    portion_factor: float = Field(default=1, ge=0.2, le=3)
    #: What an assistant should know before writing down or planning something for the person
    #: (how they eat, how they train, what not to assume). Agents read it from `GET /api/profile`.
    assistant_notes: str = Field(default="", max_length=8000)
    #: The shared-expenses module (splitting a flat's costs): off until turned on. Off, the visor
    #: shows nothing of it; shared movements keep counting only one's own share.
    shared_expenses: bool = False
    #: When the person gets up, eats and goes to bed on a working day. A `PUT` replaces it too:
    #: send back what `GET` gave.
    day_routine: DayRoutine = Field(default_factory=DayRoutine)

    @field_validator("timezone")
    @classmethod
    def _known_timezone(cls, value: str | None) -> str | None:
        if value is not None:
            try:
                ZoneInfo(value)
            except ZoneInfoNotFoundError, ValueError:
                raise ValueError("Unknown time zone.") from None
        return value

    @field_validator("portion_factor")
    @classmethod
    def _one_decimal(cls, value: float) -> float:
        if round(value, 1) != value:
            raise ValueError("A serving factor has one decimal at most.")
        return value

    @field_validator("birth_year")
    @classmethod
    def _born_already(cls, value: int | None) -> int | None:
        # A day of margin either way: the person's time zone is not known here.
        if value is not None and value > (dt.datetime.now(dt.UTC) + dt.timedelta(days=1)).year:
            raise ValueError("A year of birth cannot be in the future.")
        return value


class Profile(ProfileInput):
    # Every field is always in the answer, so the schema says so (and the visor's types too).
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    email: str


async def ensure_profile(conn: asyncpg.Connection, user_id: int) -> asyncpg.Record:
    """The user's profile row, created with the starting categories the first time."""
    row = await conn.fetchrow(
        """
        SELECT display_name, timezone, currency, height_cm, target_weight_kg, birth_year, sex,
               activity_level, portion_factor, assistant_notes, shared_expenses, day_routine
        FROM profiles WHERE user_id = $1
        """,
        user_id,
    )
    if row is not None:
        return row
    async with conn.transaction():
        row = await conn.fetchrow(
            """
            INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING
            RETURNING display_name, timezone, currency, height_cm, target_weight_kg, birth_year,
                      sex, activity_level, portion_factor, assistant_notes, shared_expenses,
                      day_routine
            """,
            user_id,
        )
        if row is None:  # Another request created it meanwhile.
            return await ensure_profile(conn, user_id)
        await conn.executemany(
            """
            INSERT INTO categories (user_id, name, position, kind) VALUES ($1, $2, $3, $4)
            ON CONFLICT DO NOTHING
            """,
            [
                (user_id, name, position, kind)
                for kind, names in (
                    ("expense", DEFAULT_CATEGORIES),
                    ("income", DEFAULT_INCOME_CATEGORIES),
                )
                for position, name in enumerate(names)
            ],
        )
    return row


async def zone_for(conn: asyncpg.Connection, user_id: int) -> dt.tzinfo:
    """Where the user lives (UTC until the visor reports a time zone)."""
    timezone = await conn.fetchval("SELECT timezone FROM profiles WHERE user_id = $1", user_id)
    try:
        return ZoneInfo(timezone) if timezone else dt.UTC
    except ZoneInfoNotFoundError, ValueError:
        return dt.UTC


async def today_for(conn: asyncpg.Connection, user_id: int) -> dt.date:
    """Today's date where the user lives (UTC until the visor reports a time zone)."""
    return dt.datetime.now(await zone_for(conn, user_id)).date()


@router.get("")
async def get_profile(user: CurrentUser, conn: ConnectionDep) -> Profile:
    row = await ensure_profile(conn, user.id)
    return Profile(email=user.email, **dict(row))


@router.put("")
async def update_profile(profile: ProfileInput, user: CurrentUser, conn: ConnectionDep) -> Profile:
    await ensure_profile(conn, user.id)
    row = await conn.fetchrow(
        """
        UPDATE profiles
        SET display_name = $2, timezone = $3, currency = $4, height_cm = $5, target_weight_kg = $6,
            birth_year = $7, sex = $8, activity_level = $9, portion_factor = $10,
            assistant_notes = $11, shared_expenses = $12, day_routine = $13
        WHERE user_id = $1
        RETURNING display_name, timezone, currency, height_cm, target_weight_kg, birth_year, sex,
                  activity_level, portion_factor, assistant_notes, shared_expenses, day_routine
        """,
        user.id,
        profile.display_name.strip(),
        profile.timezone,
        profile.currency,
        profile.height_cm,
        profile.target_weight_kg,
        profile.birth_year,
        profile.sex,
        profile.activity_level,
        profile.portion_factor,
        profile.assistant_notes.strip(),
        profile.shared_expenses,
        profile.day_routine.model_dump(mode="json"),
    )
    assert row is not None  # noqa: S101 - ensure_profile created it
    return Profile(email=user.email, **dict(row))


class PortionSuggestion(BaseModel):
    """What the profile suggests a serving should be, next to the factor the person saved.

    Guidance, not medical advice: the energy at rest by the Mifflin-St Jeor equation, times the
    activity level, against the 2,000 kcal a day a recipe's serving is taken to be for
    (`portions.py` explains it). Reading it changes nothing.
    """

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    #: The factor saved in the profile: the one planning uses.
    portion_factor: float
    #: The suggested factor, rounded to a tenth, between 0.5 and 2; null when something is
    #: missing or the person is under 18.
    suggested: float | None
    #: What the suggestion still needs, by profile field ("weight" is a measurement).
    missing: list[Missing]
    #: The formula is for adults: no suggestion under 18.
    under_18: bool
    #: The last weight measured, and its day; null if none.
    weight_kg: float | None
    weight_day: dt.date | None
    #: The age reached this year.
    age: int | None
    #: Estimated energy at rest, and a day with the activity level, in kcal.
    resting_kcal: int | None
    daily_kcal: int | None
    #: The daily energy a recipe's serving is taken to be for.
    reference_kcal: int = REFERENCE_KCAL


@router.get("/portion")
async def get_portion(user: CurrentUser, conn: ConnectionDep) -> PortionSuggestion:
    """How big a serving the profile suggests, and with what. Never saves it."""
    profile = await ensure_profile(conn, user.id)
    weight = await conn.fetchrow(
        """
        SELECT day, weight_kg FROM body_measurements
        WHERE user_id = $1 AND weight_kg IS NOT NULL
        ORDER BY day DESC LIMIT 1
        """,
        user.id,
    )
    age = age_on((await today_for(conn, user.id)).year, profile["birth_year"])
    suggestion = suggest(
        weight_kg=None if weight is None else weight["weight_kg"],
        height_cm=profile["height_cm"],
        age=age,
        sex=profile["sex"],
        activity=profile["activity_level"],
    )
    return PortionSuggestion(
        portion_factor=float(profile["portion_factor"]),
        suggested=None if suggestion.factor is None else float(suggestion.factor),
        missing=suggestion.missing,
        under_18=suggestion.under_18,
        weight_kg=None if weight is None else float(weight["weight_kg"]),
        weight_day=None if weight is None else weight["day"],
        age=age,
        resting_kcal=suggestion.resting_kcal,
        daily_kcal=suggestion.daily_kcal,
    )
