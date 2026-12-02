"""Fixtures shared by the tests."""

import os
from collections.abc import AsyncIterator, Iterator
from urllib.parse import unquote, urlsplit

import asyncpg
import httpx
import pytest
from asgi_lifespan import LifespanManager

from enver.db.pool import connect
from enver.settings import PREFIX, get_settings

#: Integration tests run against a real PostgreSQL database: `make test` and the CI set this
#: variable to a database marked as disposable by db-up or CI. Without it they are skipped.
TEST_DATABASE_ENV = f"{PREFIX}TEST_DATABASE_URL"


def test_database_url() -> str | None:
    return os.environ.get(TEST_DATABASE_ENV)


async def reset_test_schema(conn: asyncpg.Connection, name: str) -> None:
    # Check the connected database itself. A URL or a name alone does not grant permission
    # to clear its schema. A legacy or custom database needs an explicit opt-in (README).
    disposable = await conn.fetchval(
        """
        SELECT EXISTS (
            SELECT FROM pg_catalog.pg_database
            WHERE datname = pg_catalog.current_database() AND datname = $1
              AND pg_catalog.shobj_description(oid, 'pg_database') = $2
        )
        """,
        name,
        TEST_DATABASE_ENV,
    )
    if not disposable:
        pytest.fail(f"{name!r} is not marked for {TEST_DATABASE_ENV}. See the project README.")
    await conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")


@pytest.fixture
async def db_url() -> str:
    """The test database, emptied before each test."""
    url = test_database_url()
    if url is None:
        pytest.skip(f"{TEST_DATABASE_ENV} is not set")
    name = unquote(urlsplit(url).path.removeprefix("/"))
    if not name.endswith(("-test", "_test")):
        pytest.fail(f"{TEST_DATABASE_ENV} must name a disposable test database")
    async with connect(url) as conn:
        await reset_test_schema(conn, name)
    return url


@pytest.fixture
async def db_conn(db_url: str) -> AsyncIterator[asyncpg.Connection]:
    async with connect(db_url) as conn:
        yield conn


@pytest.fixture
def app_settings(db_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Point the app at the test database, migrating it at start-up, for the duration of a test."""
    monkeypatch.setenv(f"{PREFIX}DATABASE_URL", db_url)
    monkeypatch.setenv(f"{PREFIX}MIGRATE_ON_START", "true")
    # No worker loop in tests: they run the jobs themselves, when they want.
    monkeypatch.setenv(f"{PREFIX}JOBS_IN_PROCESS", "false")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


class Api:
    """Two people on the same instance: `ada` is the one the tests act as, `bob` checks isolation.

    Both clients send an API key, as a script or a coding agent would.
    """

    def __init__(self, ada: httpx.AsyncClient, bob: httpx.AsyncClient) -> None:
        self.ada = ada
        self.bob = bob


@pytest.fixture
async def api(app_settings: None, db_url: str) -> AsyncIterator[Api]:
    from enver.api.main import create_app
    from enver.auth import api_keys, users
    from enver.db.migrate import migrate

    async with connect(db_url) as conn:
        await migrate(conn)
        keys = []
        for email in ("ada@example.com", "bob@example.com"):
            user = await users.create_user(conn, email, "correct horse battery staple")
            keys.append(await api_keys.create(conn, user.id, "tests"))
    app = create_app()
    transport = httpx.ASGITransport(app=app)

    def client(key: str) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            transport=transport, base_url="https://test", headers={"Authorization": f"Bearer {key}"}
        )

    async with LifespanManager(app), client(keys[0]) as ada, client(keys[1]) as bob:
        yield Api(ada, bob)


@pytest.fixture(autouse=True)
def no_calendar_network(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """External calendars are never read from the network in tests: every address answers 404
    unless a test puts its own transport (`enver.api.calendars.transport`), and every host is a
    public one unless a test says otherwise (`resolve`). Each test starts without reads."""
    from enver.api import calendars

    async def public(host: str, port: int) -> list[str]:
        return ["93.184.215.14"]

    monkeypatch.setattr(calendars, "transport", httpx.MockTransport(lambda _: httpx.Response(404)))
    monkeypatch.setattr(calendars, "resolve", public)
    calendars.forget_reads()
    yield
    calendars.forget_reads()
