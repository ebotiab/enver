"""What the assistant and a person have said so far, kept while it waits for their answer.

A request stands alone (serverless functions keep nothing between two), so when the assistant
asks something, the conversation is stored in its owner's row and the answer brings its id back.
Rules it keeps (tests/test_agent.py, tests/test_isolation.py):

- A conversation is its owner's: another person's id, an unknown one and an expired one are the
  same to a caller, a conversation that is not there.
- It is used once: taking it deletes it, so an answer sent twice does not run twice.
- It lives `LIFETIME`, and holds text only. The client never sends the conversation itself, only
  its id: what the model reads as already said is always what the server kept.
- It is not part of an account's copy (`api/backup.py`), and emptying an account deletes it.
"""

import dataclasses
import datetime as dt
import uuid

import asyncpg
from pydantic import ValidationError
from pydantic_ai import Conversation, ConversationTypeAdapter
from pydantic_ai.usage import RunUsage

from ..api.common import fetch_one

#: How long the assistant waits for an answer.
LIFETIME = dt.timedelta(minutes=15)


async def keep(conn: asyncpg.Connection, user_id: int, conversation: Conversation) -> uuid.UUID:
    """Store a conversation that waits for an answer, and return the id that brings it back."""
    await conn.execute(
        "DELETE FROM assistant_conversations WHERE user_id = $1 AND expires_at <= now()", user_id
    )
    row = await fetch_one(
        conn,
        """
        INSERT INTO assistant_conversations (user_id, state, expires_at)
        VALUES ($1, $2, now() + $3::interval)
        RETURNING id
        """,
        user_id,
        ConversationTypeAdapter.dump_python(conversation, mode="json"),
        LIFETIME,
    )
    return row["id"]


async def take(
    conn: asyncpg.Connection, user_id: int, conversation_id: uuid.UUID
) -> Conversation | None:
    """The caller's waiting conversation, which stops waiting; None when there is none (never
    there, expired, already answered or someone else's).

    Each request has its own budget (`assistant.LIMITS`): what the earlier turns spent is not
    carried over.
    """
    state = await conn.fetchval(
        """
        DELETE FROM assistant_conversations
        WHERE id = $1 AND user_id = $2 AND expires_at > now()
        RETURNING state
        """,
        conversation_id,
        user_id,
    )
    if state is None:
        return None
    try:
        conversation = ConversationTypeAdapter.validate_python(state)
    except ValidationError:  # Stored by another version of the library: as good as expired.
        return None
    return dataclasses.replace(conversation, usage=RunUsage())


async def delete_expired(conn: asyncpg.Connection) -> None:
    await conn.execute("DELETE FROM assistant_conversations WHERE expires_at <= now()")
