"""Fixtures shared by the tests."""

import json
import os
from collections.abc import AsyncIterator, Callable, Iterator
from typing import Any
from urllib.parse import unquote, urlsplit

import asyncpg
import httpx
import pytest
from asgi_lifespan import LifespanManager
from pydantic_ai import models
from pydantic_ai.messages import (
    ModelMessage,
    ModelRequest,
    ModelResponse,
    ModelResponsePart,
    ToolCallPart,
    ToolReturnPart,
    UserPromptPart,
)
from pydantic_ai.models.function import AgentInfo, FunctionModel

from enver.db.pool import connect
from enver.settings import PREFIX, get_settings

#: No test reaches a real model: a request to one raises instead of spending. Tests use
#: Pydantic AI's TestModel or FunctionModel (pydantic_ai.models.test, .function) instead.
models.ALLOW_MODEL_REQUESTS = False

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

    Both clients send an API key, as a script or a coding agent would; `anonymous` sends none.
    """

    def __init__(
        self, ada: httpx.AsyncClient, bob: httpx.AsyncClient, anonymous: httpx.AsyncClient
    ) -> None:
        self.ada = ada
        self.bob = bob
        self.anonymous = anonymous


#: What an MCP client sends with every request after `initialize` (Streamable HTTP transport).
MCP_HEADERS = {
    "Accept": "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-11-25",
}


async def mcp_request(
    client: httpx.AsyncClient, method: str, params: dict[str, Any] | None = None
) -> httpx.Response:
    """One JSON-RPC request to the MCP server, as an MCP client sends it."""
    message: dict[str, Any] = {"jsonrpc": "2.0", "id": 1, "method": method}
    if params is not None:
        message["params"] = params
    return await client.post("/api/mcp", json=message, headers=MCP_HEADERS)


async def call_tool(
    client: httpx.AsyncClient, name: str, arguments: dict[str, Any] | None = None
) -> dict[str, Any]:
    """Call a tool through the MCP protocol and return its result (`content`, `isError`…)."""
    response = await mcp_request(client, "tools/call", {"name": name, "arguments": arguments or {}})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body.get("id") == 1, body
    assert "error" not in body, body
    return body["result"]


async def use_tool(
    client: httpx.AsyncClient, name: str, arguments: dict[str, Any] | None = None
) -> Any:
    """What a tool that worked returns: its structured content, also sent as JSON text."""
    result = await call_tool(client, name, arguments)
    assert result["isError"] is False, result
    (text,) = result["content"]
    assert text["type"] == "text"
    assert json.loads(text["text"]) == result["structuredContent"]
    return result["structuredContent"]


async def tool_error(
    client: httpx.AsyncClient, name: str, arguments: dict[str, Any] | None = None
) -> str:
    """The message of a tool call that failed: the tool ran, and said why it did nothing."""
    result = await call_tool(client, name, arguments)
    assert result["isError"] is True, result
    (text,) = result["content"]
    return text["text"]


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

    def client(key: str | None) -> httpx.AsyncClient:
        headers = {} if key is None else {"Authorization": f"Bearer {key}"}
        return httpx.AsyncClient(transport=transport, base_url="https://test", headers=headers)

    async with (
        LifespanManager(app),
        client(keys[0]) as ada,
        client(keys[1]) as bob,
        client(None) as anonymous,
    ):
        yield Api(ada, bob, anonymous)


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


# The assistant ---------------------------------------------------------------------------------


def call(tool: str, **arguments: Any) -> ToolCallPart:
    """What a model answers to use a tool."""
    return ToolCallPart(tool, arguments)


def done(text: str) -> ToolCallPart:
    """What a model answers to finish, saying what it recorded."""
    return ToolCallPart("done", {"text": text})


def ask(question: str) -> ToolCallPart:
    """What a model answers to ask the person something."""
    return ToolCallPart("ask", {"question": question})


class Script:
    """A model that says what a test wrote for it, turn by turn, and keeps what it was sent: the
    tests of the assistant decide what "the model" does, and check what the app did with it."""

    def __init__(self, turns: list[list[ModelResponsePart]]) -> None:
        self.turns = turns
        #: What each request to the model carried: the conversation so far, and its tools.
        self.requests: list[tuple[list[ModelMessage], AgentInfo]] = []

    def __call__(self, messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        self.requests.append((list(messages), info))
        return ModelResponse(parts=self.turns.pop(0))

    def _request_parts(self) -> list[Any]:
        messages = self.requests[-1][0] if self.requests else []
        return [part for m in messages if isinstance(m, ModelRequest) for part in m.parts]

    def said(self) -> list[str]:
        """What the person said, as the model last read it."""
        return [str(p.content) for p in self._request_parts() if isinstance(p, UserPromptPart)]

    def returned(self, tool: str) -> list[Any]:
        """What the tool answered to the model, call by call."""
        return [
            part.content
            for part in self._request_parts()
            if isinstance(part, ToolReturnPart)
            and (part.tool_name, part.outcome) == (tool, "success")
        ]

    def refused(self) -> list[str]:
        """What the model was told about the calls that did nothing."""
        return [
            str(part.content)
            for part in self._request_parts()
            if isinstance(part, ToolReturnPart) and part.outcome != "success"
        ]


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Callable[..., Script]:
    """Put a scripted model in place of the one `AI_MODEL` names: `model([call(...)], [done(...)])`."""
    from enver.agent import routes

    def use(*turns: list[ModelResponsePart]) -> Script:
        script = Script(list(turns))
        monkeypatch.setattr(routes, "resolve_model", lambda settings: FunctionModel(script))
        return script

    return use
