"""The project's background tasks. Add a task to `TASKS`; if it is periodic, also to `SCHEDULE`.

A task receives a connection and the payload given to `queue.enqueue` (a dict that becomes JSON).
It may run more than once (delivery is at least once), so write it to be safe to repeat.
"""

import datetime as dt
from collections.abc import Awaitable, Callable
from typing import Any

import asyncpg

from ..auth import limits, sessions
from .schedule import Daily, Every, Periodic

Task = Callable[[asyncpg.Connection, dict[str, Any]], Awaitable[None]]


async def prune_failed_jobs(conn: asyncpg.Connection, payload: dict[str, Any]) -> None:
    """Delete failed jobs after 30 days: until then `jobs failed` lists them and `jobs retry` works."""
    await conn.execute("DELETE FROM jobs WHERE failed_at < now() - interval '30 days'")


async def delete_expired_sign_in_data(conn: asyncpg.Connection, payload: dict[str, Any]) -> None:
    """Remove what has expired: sessions, attempt buckets."""
    await sessions.delete_expired(conn)
    await limits.forget_full_buckets(conn)


TASKS: dict[str, Task] = {
    "prune_failed_jobs": prune_failed_jobs,
    "delete_expired_sign_in_data": delete_expired_sign_in_data,
}

SCHEDULE: list[Periodic] = [
    Daily("prune_failed_jobs", at=dt.time(3, 0)),
    Every("delete_expired_sign_in_data", minutes=60),
]
