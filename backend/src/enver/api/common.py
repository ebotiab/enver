"""Helpers shared by the route modules."""

import datetime as dt
from typing import Annotated

import asyncpg
from fastapi import HTTPException, Path, status

#: A calendar month in the URL or the query: `2026-11`.
MONTH_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"

#: A row id in the path. PostgreSQL's BIGINT is the upper bound.
RowId = Annotated[int, Path(ge=1, le=2**63 - 1)]


def not_found(what: str) -> HTTPException:
    """404 for a row that does not exist or belongs to someone else: the two look the same."""
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found.")


def month_range(month: str) -> tuple[dt.date, dt.date]:
    """First day of `month` (`YYYY-MM`) and first day of the next one."""
    year, number = int(month[:4]), int(month[5:])
    start = dt.date(year, number, 1)
    end = dt.date(year + 1, 1, 1) if number == 12 else dt.date(year, number + 1, 1)
    return start, end


def monday_of(day: dt.date) -> dt.date:
    return day - dt.timedelta(days=day.weekday())


async def fetch_one(conn: asyncpg.Connection, query: str, *args: object) -> asyncpg.Record:
    """The row of a query that always returns one: `INSERT … RETURNING`, an aggregate."""
    row = await conn.fetchrow(query, *args)
    if row is None:
        raise LookupError("The query returned no row.")
    return row


async def fetch_id(conn: asyncpg.Connection, query: str, *args: object) -> int:
    """The first column of `fetch_one`: the id of a row just inserted, a count."""
    return (await fetch_one(conn, query, *args))[0]
