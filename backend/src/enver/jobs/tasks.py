"""The project's background tasks. Add a task to `TASKS`; if it is periodic, also to `SCHEDULE`.

A task receives a connection and the payload given to `queue.enqueue` (a dict that becomes JSON).
It may run more than once (delivery is at least once), so write it to be safe to repeat.
"""

import datetime as dt
from collections.abc import Awaitable, Callable
from typing import Any

import asyncpg

from .. import backups
from ..agent import conversations
from ..auth import limits, sessions
from .schedule import Daily, Every, Periodic

Task = Callable[[asyncpg.Connection, dict[str, Any]], Awaitable[None]]


async def prune_failed_jobs(conn: asyncpg.Connection, payload: dict[str, Any]) -> None:
    """Delete failed jobs after 30 days: until then `jobs failed` lists them and `jobs retry` works."""
    await conn.execute("DELETE FROM jobs WHERE failed_at < now() - interval '30 days'")


async def delete_expired_sign_in_data(conn: asyncpg.Connection, payload: dict[str, Any]) -> None:
    """Remove what has expired: sessions, attempt buckets, the assistant's unanswered
    questions."""
    await sessions.delete_expired(conn)
    await limits.forget_full_buckets(conn)
    await conversations.delete_expired(conn)


async def back_up_accounts(conn: asyncpg.Connection, payload: dict[str, Any]) -> None:
    """Queue a backup of each active account (backups.py); nothing while backups are off.

    One job per account, so that a failure is retried for that account alone.
    """
    if backups.open_vault() is None:
        return
    # queue.enqueue, in one statement (queue.py imports this module, so not the function).
    await conn.execute(
        """
        INSERT INTO jobs (task, payload)
        SELECT 'back_up_account', jsonb_build_object('user_id', id, 'queued_at', now())
        FROM users WHERE is_active
        """
    )


async def back_up_account(conn: asyncpg.Connection, payload: dict[str, Any]) -> None:
    """Store an encrypted copy of one account and prune its old ones (backups.py)."""
    vault = backups.open_vault()
    user_id = int(payload["user_id"])
    if vault is None or not await conn.fetchval(
        "SELECT is_active FROM users WHERE id = $1", user_id
    ):
        return
    queued_at = payload.get("queued_at")
    since = dt.datetime.fromisoformat(queued_at) if queued_at else None
    await backups.back_up(conn, vault, user_id, since=since)


TASKS: dict[str, Task] = {
    "prune_failed_jobs": prune_failed_jobs,
    "delete_expired_sign_in_data": delete_expired_sign_in_data,
    "back_up_accounts": back_up_accounts,
    "back_up_account": back_up_account,
}

SCHEDULE: list[Periodic] = [
    Daily("prune_failed_jobs", at=dt.time(3, 0)),
    Every("delete_expired_sign_in_data", minutes=60),
    # Early morning in Europe, at the first tick from 02:00 UTC.
    Daily("back_up_accounts", at=dt.time(2, 0)),
]
