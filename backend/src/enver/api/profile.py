"""The signed-in person's settings: name, time zone, currency, goals, notes for assistants and the
optional modules they use."""

import datetime as dt
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import asyncpg
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..auth.deps import CurrentUser
from ..defaults import DEFAULT_CATEGORIES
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


class Profile(ProfileInput):
    # Every field is always in the answer, so the schema says so (and the visor's types too).
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    email: str


async def ensure_profile(conn: asyncpg.Connection, user_id: int) -> asyncpg.Record:
    """The user's profile row, created with the starting categories the first time."""
    row = await conn.fetchrow(
        "SELECT display_name, timezone, currency, height_cm, target_weight_kg, assistant_notes,"
        " shared_expenses, day_routine FROM profiles WHERE user_id = $1",
        user_id,
    )
    if row is not None:
        return row
    async with conn.transaction():
        row = await conn.fetchrow(
            """
            INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING
            RETURNING display_name, timezone, currency, height_cm, target_weight_kg, assistant_notes,
                      shared_expenses, day_routine
            """,
            user_id,
        )
        if row is None:  # Another request created it meanwhile.
            return await ensure_profile(conn, user_id)
        await conn.executemany(
            """
            INSERT INTO categories (user_id, name, position) VALUES ($1, $2, $3)
            ON CONFLICT DO NOTHING
            """,
            [(user_id, name, position) for position, name in enumerate(DEFAULT_CATEGORIES)],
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
            assistant_notes = $7, shared_expenses = $8, day_routine = $9
        WHERE user_id = $1
        RETURNING display_name, timezone, currency, height_cm, target_weight_kg, assistant_notes,
                  shared_expenses, day_routine
        """,
        user.id,
        profile.display_name.strip(),
        profile.timezone,
        profile.currency,
        profile.height_cm,
        profile.target_weight_kg,
        profile.assistant_notes.strip(),
        profile.shared_expenses,
        profile.day_routine.model_dump(mode="json"),
    )
    assert row is not None  # noqa: S101 - ensure_profile created it
    return Profile(email=user.email, **dict(row))
