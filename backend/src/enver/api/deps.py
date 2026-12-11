"""FastAPI dependencies."""

from collections.abc import AsyncIterator
from typing import Annotated

import asyncpg
from fastapi import Depends, Request

from ..db.pool import Database


def get_database(request: Request) -> Database:
    return request.app.state.database


async def get_connection(request: Request) -> AsyncIterator[asyncpg.Connection]:
    async with get_database(request).acquire() as conn:
        yield conn


#: A connection of the pool for the whole request: what almost every route wants.
ConnectionDep = Annotated[asyncpg.Connection, Depends(get_connection)]
#: The pool itself, for a route that waits on something slow (the network) and must not keep a
#: connection meanwhile: `async with database.acquire() as conn:` around each group of queries.
#: Such a route identifies its caller with `BriefUser` (`auth/deps.py`), never `CurrentUser`.
DatabaseDep = Annotated[Database, Depends(get_database)]
