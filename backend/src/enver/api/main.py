"""Every route lives under /api, so the visor and the API can share a domain."""

import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress

import logfire
from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from .. import __version__
from ..agent import routes as agent_routes
from ..auth import routes as auth_routes
from ..db.migrate import migrate
from ..db.pool import Database, connect
from ..jobs import queue as jobs_queue
from ..jobs import routes as jobs_routes
from ..observability import configure_logfire, instrument_api
from ..settings import get_settings
from . import (
    agenda,
    backup,
    backups,
    calendars,
    exercises,
    finance,
    flat,
    goals,
    guidelines,
    mcp,
    meals,
    menus,
    notes,
    plan,
    profile,
    routes,
    sections,
    today,
    training,
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    settings = get_settings()
    database: Database = app.state.database
    if settings.migrate_on_start:
        async with connect(settings.database_url) as conn:
            applied = await migrate(conn)
        logfire.info("migrations applied at start-up: {applied}", applied=applied)
    await database.pool()
    worker: asyncio.Task[None] | None = None
    if settings.jobs_in_process:
        worker = asyncio.create_task(jobs_queue.run_forever(database))
    # One record per start: tells from when this version serves, even if nobody called it yet.
    logfire.info("api started")
    try:
        yield
    finally:
        if worker is not None:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker
        await database.close()


async def no_store_by_default(request: Request, call_next: RequestResponseEndpoint) -> Response:
    """Responses carry `Cache-Control: no-store` unless their route sets `Cache-Control` itself.

    A shared cache between the API and its clients (Vercel's CDN on a proxied `/api`, any proxy)
    must never keep a response that depends on who asked and serve it to someone else. A route
    whose data is public and may be cached sets the header itself, e.g. `public, max-age=60`.
    """
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    return response


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logfire(settings)
    app = FastAPI(
        title="Enver API",
        version=__version__,
        description="A private personal hub for your agenda, training, meals and money, in one web app.",
        lifespan=lifespan,
    )
    app.state.database = Database(
        settings.database_url,
        min_size=settings.db_pool_min_size,
        max_size=settings.db_pool_max_size,
    )
    instrument_api(app)
    app.add_middleware(BaseHTTPMiddleware, dispatch=no_store_by_default)
    app.include_router(routes.router, prefix="/api")
    app.include_router(agent_routes.router, prefix="/api")
    app.include_router(auth_routes.router, prefix="/api")
    app.include_router(jobs_routes.router, prefix="/api")
    # One module per area of the app; each route takes `user: CurrentUser` and filters by it.
    for module in (
        profile,
        today,
        agenda,
        calendars,
        training,
        exercises,
        meals,
        menus,
        sections,
        finance,
        flat,
        plan,
        goals,
        guidelines,
        notes,
        backup,
        backups,
    ):
        app.include_router(module.router, prefix="/api")
    # The same areas as tools for agents, over MCP, with an API key (`mcp.py`).
    app.include_router(mcp.router, prefix="/api")
    return app


app = create_app()
