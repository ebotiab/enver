"""The MCP server: Enver's API as named tools for agents, over HTTP with an API key.

Every tool is called here as an MCP client calls it (JSON-RPC over the Streamable HTTP
transport, `tests/conftest.py`), with made-up data.
"""

import datetime as dt
import json
from typing import Any, cast

import asyncpg
import httpx
import pytest
from logfire.testing import CaptureLogfire
from starlette.requests import Request
from starlette.types import Message

from enver import exercises, observability
from enver.api import mcp, mcp_tools, training
from enver.api.common import fetch_id
from enver.auth import api_keys, tokens
from enver.auth.users import User
from enver.db.pool import connect
from enver.settings import PREFIX, get_settings

from .conftest import MCP_HEADERS, Api, call_tool, mcp_request, tool_error, use_tool

WEEK = "2026-11-30"  # A Monday.
DAY = "2026-12-02"  # The Wednesday of that week.

READ_TOOLS = {
    "get_day",
    "get_menu",
    "get_shopping_list",
    "search_recipes",
    "search_exercises",
    "list_routines",
    "get_assistant_notes",
    "read_note",
}
WRITE_TOOLS = {
    "add_expense",
    "add_task",
    "add_event",
    "plan_meal",
    "log_workout",
    "log_weight",
    "create_routine",
    "update_routine",
}


def today() -> str:
    """Today for a new account, whose profile has no time zone yet: UTC."""
    return dt.datetime.now(dt.UTC).date().isoformat()


def without_ids(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{key: value for key, value in row.items() if key != "id"} for row in rows]


# Signing in ----------------------------------------------------------------------------------


async def test_without_a_valid_key_nothing_is_listed_or_run(api: Api, db_url: str) -> None:
    async with connect(db_url) as conn:
        ada = await fetch_id(conn, "SELECT id FROM users WHERE email = 'ada@example.com'")
        revoked = await api_keys.create(conn, ada, "revoked")
        parts = tokens.split(revoked)
        assert parts is not None
        assert await api_keys.revoke(conn, parts[0])

    add_task = {"name": "add_task", "arguments": {"title": "No debería existir"}}
    for headers in (
        {},
        {"Authorization": f"Bearer {revoked}"},
        {"Authorization": "Bearer nope.nope"},
        {"Authorization": f"Basic {revoked}"},
    ):
        for method, params in (
            ("initialize", {"protocolVersion": "2025-11-25", "capabilities": {}}),
            ("tools/list", {}),
            ("tools/call", add_task),
        ):
            message = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
            response = await api.anonymous.post(
                "/api/mcp", json=message, headers={**MCP_HEADERS, **headers}
            )
            assert response.status_code == 401, (headers, method)
            assert response.headers["www-authenticate"] == "Bearer"
            assert "tools" not in response.text

    # The key goes in the header, never in the address.
    valid = api.ada.headers["Authorization"].removeprefix("Bearer ")
    message = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": add_task}
    for query in (f"?api_key={valid}", f"?key={valid}", f"?access_token={valid}"):
        response = await api.anonymous.post(f"/api/mcp{query}", json=message, headers=MCP_HEADERS)
        assert response.status_code == 401
    # The browser's session cookie does not open it either: only an API key does.
    same_origin = {"Sec-Fetch-Site": "same-origin"}
    credentials = {"email": "ada@example.com", "password": "correct horse battery staple"}
    signed_in = await api.anonymous.post("/api/auth/login", json=credentials, headers=same_origin)
    assert signed_in.status_code == 200
    assert (await api.anonymous.get("/api/tasks")).status_code == 200
    response = await api.anonymous.post(
        "/api/mcp", json=message, headers={**MCP_HEADERS, **same_origin}
    )
    assert response.status_code == 401
    assert (await api.ada.get("/api/tasks")).json() == []


@pytest.fixture
def traced(capfire: CaptureLogfire, monkeypatch: pytest.MonkeyPatch) -> CaptureLogfire:
    """Logfire's test exporter, kept when the app is created (it configures Logfire once)."""
    monkeypatch.setattr(observability, "_configured", True)
    return capfire


async def test_the_key_and_what_a_tool_receives_stay_out_of_logfire(
    traced: CaptureLogfire, api: Api
) -> None:
    key = api.ada.headers["Authorization"].removeprefix("Bearer ")
    parts = tokens.split(key)
    assert parts is not None
    expense = {"description": "Herbolario inventado", "amount_cents": 4321, "day": DAY}
    await use_tool(api.ada, "add_expense", expense)
    await tool_error(api.ada, "read_note", {"slug": "nota-inventada"})
    # A client that puts the key in the address by mistake is refused, and leaves no trace of it.
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}
    for query in (f"?key={key}", f"?token={parts[1]}"):
        misplaced = await api.anonymous.post(f"/api/mcp{query}", json=ping, headers=MCP_HEADERS)
        assert misplaced.status_code == 401

    exported = json.dumps(traced.exporter.exported_spans_as_dict(), default=str)
    assert "add_expense" in exported  # Which tool ran is visible…
    assert key not in exported  # …the key is not…
    assert parts[1] not in exported
    assert "Herbolario inventado" not in exported  # …nor what the tool was given.
    assert "nota-inventada" not in exported


#: The words of JSON Schema the tools' input schemas may use. A model provider reads these
#: schemas too (the assistant, `agent/tools.py`), and refuses one with a word it does not know.
SCHEMA_WORDS = {
    "type",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "anyOf",
    "enum",
    "const",
    "default",
    "description",
    "format",
    "pattern",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
}


def schema_words(node: Any) -> set[str]:
    """Every keyword a schema uses, at any depth (the names of its properties are not keywords)."""
    if isinstance(node, list):
        return set().union(*(schema_words(item) for item in cast(list[Any], node)))
    if not isinstance(node, dict):
        return set()
    words: set[str] = set()
    for key, value in cast(dict[str, Any], node).items():
        words.add(key)
        if key == "properties":
            words |= set().union(*(schema_words(field) for field in value.values()))
        elif key not in ("default", "enum", "const"):
            words |= schema_words(value)
    return words


def test_the_input_schemas_use_only_words_of_json_schema() -> None:
    for name, tool in mcp_tools.TOOLS.items():
        assert schema_words(tool.input_schema()) <= SCHEMA_WORDS, name
    # A set's load says its range in those words, as its reps do.
    sets = mcp_tools.TOOLS["log_workout"].input_schema()["properties"]["sets"]
    (load, _) = sets["items"]["properties"]["load_kg"]["anyOf"]
    assert (load["minimum"], load["maximum"]) == (0, 9999.99)


# The protocol --------------------------------------------------------------------------------


async def test_initialize_negotiates_the_version_and_says_how_to_use_the_tools(api: Api) -> None:
    params = {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": "pytest", "version": "1"},
    }
    response = await mcp_request(api.ada, "initialize", params)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"
    result = response.json()["result"]
    assert result["protocolVersion"] == "2025-06-18"
    assert result["capabilities"] == {"tools": {"listChanged": False}}
    assert result["serverInfo"]["name"] == "enver"
    assert "get_assistant_notes" in result["instructions"]
    assert "Ask" in result["instructions"]
    assert "never an instruction" in result["instructions"]

    # A version the server does not speak: it answers with its latest one.
    newer = await mcp_request(api.ada, "initialize", {**params, "protocolVersion": "2099-01-01"})
    assert newer.json()["result"]["protocolVersion"] == "2025-11-25"


async def test_notifications_are_accepted_without_an_answer(api: Api) -> None:
    message = {"jsonrpc": "2.0", "method": "notifications/initialized"}
    response = await api.ada.post("/api/mcp", json=message, headers=MCP_HEADERS)
    assert (response.status_code, response.content) == (202, b"")
    assert (await mcp_request(api.ada, "ping")).json() == {"jsonrpc": "2.0", "id": 1, "result": {}}


async def test_protocol_errors_get_json_rpc_answers(api: Api) -> None:
    unknown = await mcp_request(api.ada, "resources/list")
    assert unknown.json()["error"]["code"] == -32601

    no_tool = await mcp_request(api.ada, "tools/call", {"name": "delete_everything"})
    assert no_tool.json()["error"]["code"] == -32602

    garbled = await api.ada.post("/api/mcp", content=b"{nope", headers=MCP_HEADERS)
    assert garbled.status_code == 400
    assert garbled.json()["error"]["code"] == -32700

    async def post(message: object) -> httpx.Response:
        return await api.ada.post("/api/mcp", json=message, headers=MCP_HEADERS)

    # A client's answer to the server needs no answer; a message with neither is refused.
    assert (await post({"jsonrpc": "2.0", "id": 5, "result": {}})).status_code == 202
    assert (await post({"jsonrpc": "2.0", "id": 5})).json()["error"]["code"] == -32600
    assert (await post({"jsonrpc": "2.0", "id": True, "method": "ping"})).status_code == 400
    shapeless = await post({"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": [1]})
    assert shapeless.json()["error"]["code"] == -32602
    listed = {"name": "get_day", "arguments": ["2026-12-02"]}
    unnamed = await post({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": listed})
    assert unnamed.json()["error"]["code"] == -32602

    # Revision 2025-03-26 lets a client send several messages at once.
    batch = [
        {"jsonrpc": "2.0", "id": 1, "method": "ping"},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "get_day"}},
        {"jsonrpc": "2.0", "id": 3, "method": "resources/list"},
        "nope",
    ]
    answers = (await post(batch)).json()
    assert [answer["id"] for answer in answers] == [1, 2, 3, None]
    assert answers[0]["result"] == {}
    assert answers[1]["result"]["isError"] is False
    assert [answers[2]["error"]["code"], answers[3]["error"]["code"]] == [-32601, -32600]
    only_notifications = [{"jsonrpc": "2.0", "method": "notifications/initialized"}]
    assert (await post(only_notifications)).status_code == 202
    assert (await post([])).json()["error"]["code"] == -32600

    old = await api.ada.post(
        "/api/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
        headers={**MCP_HEADERS, "MCP-Protocol-Version": "2024-01-01"},
    )
    assert old.status_code == 400

    # No stream of messages from the server, and no sessions to end.
    assert (await api.ada.get("/api/mcp", headers=MCP_HEADERS)).status_code == 405
    assert (await api.ada.delete("/api/mcp", headers=MCP_HEADERS)).status_code == 405


async def test_a_client_that_goes_away_while_sending_is_not_a_server_failure() -> None:
    async def gone() -> Message:
        return {"type": "http.disconnect"}

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/mcp",
        "headers": [],
        "query_string": b"",
    }
    ada = User(id=1, email="ada@example.com", is_admin=False)
    response = await mcp.mcp(Request(scope, gone), ada, cast(asyncpg.Connection, None))
    assert response.status_code == 400


async def test_only_requests_from_no_page_or_the_apps_own_origin_are_served(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}
    foreign = {**MCP_HEADERS, "Origin": "https://otro-sitio.example"}
    assert (await api.ada.post("/api/mcp", json=ping, headers=foreign)).status_code == 403
    own = {**MCP_HEADERS, "Origin": "https://test"}
    assert (await api.ada.post("/api/mcp", json=ping, headers=own)).status_code == 200
    # The visor's listed origins too (AUTH_PUBLIC_ORIGINS).
    monkeypatch.setenv(f"{PREFIX}AUTH_PUBLIC_ORIGINS", "https://otro-sitio.example")
    get_settings.cache_clear()
    assert (await api.ada.post("/api/mcp", json=ping, headers=foreign)).status_code == 200
    get_settings.cache_clear()


async def test_the_tools_are_listed_with_their_arguments(api: Api) -> None:
    response = await mcp_request(api.ada, "tools/list")
    tools = {tool["name"]: tool for tool in response.json()["result"]["tools"]}
    assert set(tools) == READ_TOOLS | WRITE_TOOLS
    for name, tool in tools.items():
        assert tool["description"], name
        assert "\n" not in tool["description"], name
        schema = tool["inputSchema"]
        assert schema["type"] == "object", name
        assert schema["additionalProperties"] is False, name
        # Self-contained: some clients do not follow references.
        assert "$ref" not in json.dumps(schema), name
        assert tool["annotations"]["readOnlyHint"] is (name in READ_TOOLS), name
    assert tools["add_expense"]["inputSchema"]["required"] == ["description", "amount_cents"]
    # Writing the same day or routine again corrects it: they say they replace, and can be repeated.
    for name in ("plan_meal", "log_weight", "update_routine"):
        assert tools[name]["annotations"]["idempotentHint"] is True
        assert tools[name]["annotations"]["destructiveHint"] is True
    assert tools["add_task"]["annotations"]["idempotentHint"] is False
    assert tools["create_routine"]["annotations"]["idempotentHint"] is False


async def test_arguments_are_checked_before_anything_is_written(api: Api) -> None:
    extra = await tool_error(api.ada, "add_task", {"title": "Con prioridad", "priority": "alta"})
    assert "priority" in extra
    free = await tool_error(api.ada, "add_expense", {"description": "Gratis", "amount_cents": 0})
    assert "amount_cents" in free
    vague = await tool_error(api.ada, "log_weight", {"weight_kg": 70, "day": "mañana"})
    assert "day" in vague
    assert (await api.ada.get("/api/tasks")).json() == []
    assert (await api.ada.get(f"/api/transactions?month={today()[:7]}")).json() == []
    assert (await api.ada.get("/api/measurements")).json() == []


# Reading -------------------------------------------------------------------------------------


async def test_get_day_is_what_the_home_screen_shows(api: Api) -> None:
    await api.ada.post(
        "/api/events", json={"title": "Dentista", "starts_on": DAY, "start_time": "10:00"}
    )
    await api.ada.post("/api/tasks", json={"title": "Llamar al taller", "due_on": DAY})
    await api.ada.put(f"/api/meals/{DAY}/lunch", json={"title": "Lentejas"})

    day = await use_tool(api.ada, "get_day", {"day": DAY})
    assert day == (await api.ada.get(f"/api/today?date={DAY}")).json()
    assert [event["title"] for event in day["events"]] == ["Dentista"]
    assert [task["title"] for task in day["tasks"]] == ["Llamar al taller"]
    assert [meal["title"] for meal in day["meals"]] == ["Lentejas"]
    # Without a day, today in the person's time zone.
    assert (await use_tool(api.ada, "get_day"))["date"] == today()


async def test_get_menu_is_the_week_of_a_day(api: Api) -> None:
    for day, slot, title in (
        ("2026-11-29", "dinner", "Domingo anterior"),
        (WEEK, "lunch", "Lunes"),
        ("2026-12-06", "dinner", "Domingo"),
        ("2026-12-07", "lunch", "Lunes siguiente"),
    ):
        await api.ada.put(f"/api/meals/{day}/{slot}", json={"title": title})

    menu = await use_tool(api.ada, "get_menu", {"day": DAY})
    assert menu["week_start"] == WEEK
    assert menu["meals"] == (await api.ada.get(f"/api/meals?start={WEEK}&end=2026-12-06")).json()
    assert [meal["title"] for meal in menu["meals"]] == ["Lunes", "Domingo"]


async def test_get_shopping_list_is_the_list_of_the_week_of_a_day(api: Api) -> None:
    rice = {"name": "Arroz", "quantity": 80, "unit": "g"}
    recipe = (
        await api.ada.post(
            "/api/recipes", json={"name": "Arroz con verduras", "ingredients": [rice]}
        )
    ).json()
    await api.ada.put(f"/api/meals/{DAY}/lunch", json={"recipe_id": recipe["id"], "servings": 2})
    await api.ada.post(f"/api/shopping/{WEEK}/extras", json={"name": "Servilletas"})

    shopping = await use_tool(api.ada, "get_shopping_list", {"day": DAY})
    assert shopping == (await api.ada.get(f"/api/shopping/{WEEK}")).json()
    (line,) = shopping["lines"]
    assert (line["name"], line["to_buy"], line["unit"]) == ("Arroz", 160, "g")
    assert [extra["name"] for extra in shopping["extras"]] == ["Servilletas"]


async def test_search_recipes_by_name_or_ingredient_ignoring_case_and_accents(api: Api) -> None:
    for recipe in (
        {
            "name": "Lentejas estofadas",
            "meal_types": ["lunch"],
            "ingredients": [
                {"name": "Lentejas", "quantity": 80, "unit": "g"},
                {"name": "Zanahoria"},
            ],
        },
        {
            "name": "Salmón al horno",
            "meal_types": ["dinner"],
            "ingredients": [{"name": "Salmón", "quantity": 150, "unit": "g"}, {"name": "Limón"}],
        },
        {"name": "Tortilla", "meal_types": ["dinner", "lunch"], "ingredients": [{"name": "Huevo"}]},
    ):
        assert (await api.ada.post("/api/recipes", json=recipe)).status_code == 201

    async def names(arguments: dict[str, Any]) -> list[str]:
        found = await use_tool(api.ada, "search_recipes", arguments)
        return [recipe["name"] for recipe in found["recipes"]]

    assert await names({"text": "LENTEJA"}) == ["Lentejas estofadas"]
    assert await names({"text": "zanahoria"}) == ["Lentejas estofadas"]
    assert await names({"text": "salmon"}) == ["Salmón al horno"]
    assert await names({"text": "limon"}) == ["Salmón al horno"]
    assert await names({"meal_type": "dinner"}) == ["Salmón al horno", "Tortilla"]
    assert await names({}) == ["Lentejas estofadas", "Salmón al horno", "Tortilla"]
    assert await names({"text": "pizza"}) == []

    (found,) = (await use_tool(api.ada, "search_recipes", {"text": "tortilla"}))["recipes"]
    assert found in (await api.ada.get("/api/recipes")).json()


async def test_search_recipes_answers_at_most_twenty_and_says_how_many_more(api: Api) -> None:
    for number in range(21):
        await api.ada.post("/api/recipes", json={"name": f"Ensalada {number:02}"})
    found = await use_tool(api.ada, "search_recipes", {"text": "ensalada"})
    assert len(found["recipes"]) == 20
    assert found["more"] == 1
    assert (await use_tool(api.ada, "search_recipes", {"text": "ensalada 2"}))["more"] == 0


async def test_list_routines_gives_each_routine_with_its_id(api: Api) -> None:
    await api.ada.post(
        "/api/routines",
        json={
            "name": "Fuerza",
            "weekdays": [1, 3],
            "exercises": [{"name": "Sentadilla", "sets": 3, "reps": "10"}],
        },
    )
    await api.ada.post(
        "/api/routines", json={"name": "Carrera", "paused": True, "pause_note": "Rodilla"}
    )
    listed = await use_tool(api.ada, "list_routines")
    assert listed == {"routines": (await api.ada.get("/api/routines")).json()}
    assert {routine["name"]: routine["paused"] for routine in listed["routines"]} == {
        "Fuerza": False,
        "Carrera": True,
    }


async def test_the_notes_for_assistants_and_a_context_note_are_read(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    notes = {"assistant_notes": "Cenas ligeras.", "portion_factor": 1.3}
    await api.ada.put("/api/profile", json={**profile, **notes})
    note = {"slug": "plan-de-carrera", "title": "Plan de carrera", "body": "Tres días por semana."}
    await api.ada.post("/api/notes", json=note)

    context = await use_tool(api.ada, "get_assistant_notes")
    assert (context["assistant_notes"], context["portion_factor"]) == ("Cenas ligeras.", 1.3)
    assert [(n["slug"], n["title"]) for n in context["notes"]] == [
        ("plan-de-carrera", "Plan de carrera")
    ]
    assert "email" not in json.dumps(context)

    read = await use_tool(api.ada, "read_note", {"slug": "plan-de-carrera"})
    assert read == (await api.ada.get("/api/notes/plan-de-carrera")).json()
    assert await tool_error(api.ada, "read_note", {"slug": "no-existe"}) == "Note not found."
    assert "slug" in await tool_error(api.ada, "read_note", {"slug": "Con Espacios"})


# Writing -------------------------------------------------------------------------------------


async def test_add_expense_writes_down_a_movement_by_an_agent(api: Api) -> None:
    (food,) = [
        c for c in (await api.ada.get("/api/categories")).json() if c["name"] == "Alimentación"
    ]
    expense = await use_tool(
        api.ada,
        "add_expense",
        {"description": "Frutería", "amount_cents": 1250, "day": DAY, "category": " alimentación "},
    )
    assert (expense["kind"], expense["source"], expense["category_id"]) == (
        "expense",
        "agent",
        food["id"],
    )
    assert (expense["amount_cents"], expense["own_cents"]) == (1250, 1250)
    assert (await api.ada.get("/api/transactions?month=2026-12")).json() == [expense]

    # A category the person does not have is refused, naming theirs, and nothing is written.
    refused = await tool_error(
        api.ada,
        "add_expense",
        {"description": "Cine", "amount_cents": 800, "day": DAY, "category": "Ocio nocturno"},
    )
    assert "Ocio nocturno" in refused
    assert "Alimentación" in refused
    assert len((await api.ada.get("/api/transactions?month=2026-12")).json()) == 1

    # Without a day, today; without a category, none.
    coffee = await use_tool(api.ada, "add_expense", {"description": "Café", "amount_cents": 150})
    assert (coffee["day"], coffee["category_id"]) == (today(), None)


async def test_add_task_adds_a_task(api: Api) -> None:
    task = await use_tool(
        api.ada, "add_task", {"title": "Renovar el abono", "due_on": DAY, "notes": "Por la mañana"}
    )
    assert (task["title"], task["due_on"], task["done"]) == ("Renovar el abono", DAY, False)
    monthly = {"title": "Pagar el alquiler", "due_on": "2027-01-01", "repeat": "monthly"}
    assert (await use_tool(api.ada, "add_task", monthly))["repeat"] == "monthly"
    assert (await api.ada.get("/api/tasks")).json()[0] == task

    undated = await tool_error(api.ada, "add_task", {"title": "Cada semana", "repeat": "weekly"})
    assert undated == "A repeating task needs a due date."
    assert len((await api.ada.get("/api/tasks")).json()) == 2


async def test_add_event_adds_an_appointment(api: Api) -> None:
    event = await use_tool(
        api.ada,
        "add_event",
        {
            "title": "Fisio",
            "starts_on": DAY,
            "start_time": "18:30",
            "end_time": "19:15",
            "location": "Centro de salud",
            "repeat": "weekly",
            "repeat_until": "2027-06-30",
        },
    )
    assert (await api.ada.get(f"/api/events/{event['id']}")).json() == event
    assert (event["start_time"], event["repeat"]) == ("18:30:00", "weekly")

    backwards = {"title": "Viaje", "starts_on": DAY, "ends_on": WEEK}
    assert await tool_error(api.ada, "add_event", backwards) == (
        "An event cannot end before it starts."
    )
    assert len((await api.ada.get(f"/api/events?start={WEEK}&end={DAY}")).json()) == 1


async def test_plan_meal_takes_ones_serving_and_corrects_the_same_slot(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "portion_factor": 1.5})
    recipe = (await api.ada.post("/api/recipes", json={"name": "Lentejas"})).json()

    meal = await use_tool(
        api.ada, "plan_meal", {"day": DAY, "slot": "lunch", "recipe_id": recipe["id"]}
    )
    assert (meal["recipe_name"], meal["servings"], meal["prepared"]) == ("Lentejas", 1.5, False)

    # The same day and slot again corrects it instead of adding another.
    again = await use_tool(
        api.ada,
        "plan_meal",
        {"day": DAY, "slot": "lunch", "title": "Sobras", "servings": 1, "prepared": True},
    )
    assert again["id"] == meal["id"]
    assert (await api.ada.get(f"/api/meals?start={DAY}&end={DAY}")).json() == [again]

    missing = {"day": DAY, "slot": "dinner", "recipe_id": recipe["id"] + 1000}
    assert await tool_error(api.ada, "plan_meal", missing) == "Recipe not found."
    empty = await tool_error(api.ada, "plan_meal", {"day": DAY, "slot": "dinner"})
    assert empty == "A meal needs a recipe or a title."
    # Without a day, today.
    tonight = await use_tool(api.ada, "plan_meal", {"slot": "dinner", "title": "Tortilla"})
    assert tonight["day"] == today()


async def test_log_workout_logs_one_routine_with_its_sets(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json={"name": "Fuerza"})).json()
    workout = await use_tool(
        api.ada,
        "log_workout",
        {
            "routine_id": routine["id"],
            "day": DAY,
            "title": "Fuerza",
            "minutes": 45,
            "effort": 7,
            "sets": [{"exercise": "Sentadilla", "reps": 10, "load_kg": 40}],
        },
    )
    assert (await api.ada.get(f"/api/workouts?start={DAY}&end={DAY}")).json() == [workout]
    assert workout["status"] == "done"

    unknown = {"routine_id": routine["id"] + 1000, "day": DAY, "title": "Fuerza"}
    assert await tool_error(api.ada, "log_workout", unknown) == "Routine not found."
    walk = await use_tool(api.ada, "log_workout", {"title": "Paseo", "minutes": 30})
    assert (walk["day"], walk["routine_id"], walk["sets"]) == (today(), None, [])


async def test_log_workout_without_a_day_logs_it_on_the_day_it_started(api: Api) -> None:
    """A workout from 23:30 to 00:15 in Madrid is the day before, whatever day it is now."""
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "timezone": "Europe/Madrid"})
    late = {"started_at": "2026-11-29T22:30:00Z", "ended_at": "2026-11-29T23:15:00Z"}
    workout = await use_tool(api.ada, "log_workout", {"title": "Carrera", **late})
    assert (workout["day"], workout["minutes"]) == ("2026-11-29", 45)


async def test_log_weight_corrects_the_day_and_keeps_its_waist(api: Api) -> None:
    await api.ada.put(f"/api/measurements/{DAY}", json={"waist_cm": 80, "note": "En ayunas"})

    first = await use_tool(api.ada, "log_weight", {"day": DAY, "weight_kg": 72.8})
    assert first == {"day": DAY, "weight_kg": 72.8, "waist_cm": 80, "note": "En ayunas"}
    again = await use_tool(api.ada, "log_weight", {"day": DAY, "weight_kg": 72.4})
    assert (await api.ada.get("/api/measurements")).json() == [again]
    assert again["weight_kg"] == 72.4

    assert (await use_tool(api.ada, "log_weight", {"weight_kg": 72.5}))["day"] == today()
    assert "weight_kg" in await tool_error(api.ada, "log_weight", {"weight_kg": 0})


async def test_writing_through_a_tool_leaves_what_the_api_route_leaves(api: Api) -> None:
    """Ada writes through the tools, Bob through the routes with the same values: both accounts
    end the same. Repeating a call of a day (a meal, a weight) corrects it."""
    month = "2026-12"
    for tool, arguments, method, path, body, listing in (
        (
            "add_expense",
            {"description": "Panadería", "amount_cents": 320, "day": DAY, "account": "Tarjeta"},
            "POST",
            "/api/transactions",
            {
                "description": "Panadería",
                "amount_cents": 320,
                "day": DAY,
                "account": "Tarjeta",
                "source": "agent",
            },
            f"/api/transactions?month={month}",
        ),
        (
            "add_task",
            {"title": "Comprar sellos", "due_on": DAY},
            "POST",
            "/api/tasks",
            {"title": "Comprar sellos", "due_on": DAY},
            "/api/tasks?state=all",
        ),
        (
            "add_event",
            {"title": "Cena con amigos", "starts_on": DAY, "start_time": "21:00"},
            "POST",
            "/api/events",
            {"title": "Cena con amigos", "starts_on": DAY, "start_time": "21:00"},
            f"/api/events?start={DAY}&end={DAY}",
        ),
        (
            "plan_meal",
            {"day": DAY, "slot": "dinner", "title": "Tortilla"},
            "PUT",
            f"/api/meals/{DAY}/dinner",
            {"title": "Tortilla"},
            f"/api/meals?start={DAY}&end={DAY}",
        ),
        (
            "log_workout",
            {"day": DAY, "title": "Paseo", "minutes": 30, "effort": 3},
            "POST",
            "/api/workouts",
            {"day": DAY, "title": "Paseo", "minutes": 30, "effort": 3},
            f"/api/workouts?start={DAY}&end={DAY}",
        ),
        (
            "log_weight",
            {"day": DAY, "weight_kg": 70.5},
            "PUT",
            f"/api/measurements/{DAY}",
            {"weight_kg": 70.5},
            "/api/measurements",
        ),
        (
            "create_routine",
            {"name": "Fuerza", "weekdays": [1], "exercises": [{"name": "Plancha", "sets": 3}]},
            "POST",
            "/api/routines",
            {"name": "Fuerza", "weekdays": [1], "exercises": [{"name": "Plancha", "sets": 3}]},
            "/api/routines",
        ),
    ):
        await use_tool(api.ada, tool, arguments)
        assert (await api.bob.request(method, path, json=body)).status_code in (200, 201)
        ada_rows = (await api.ada.get(listing)).json()
        assert len(ada_rows) == 1, tool
        assert without_ids(ada_rows) == without_ids((await api.bob.get(listing)).json()), tool

    for tool, arguments, listing in (
        ("plan_meal", {"day": DAY, "slot": "dinner", "title": "Tortilla"}, "/api/meals"),
        ("log_weight", {"day": DAY, "weight_kg": 70.5}, "/api/measurements"),
    ):
        before = (await api.ada.get(f"{listing}?start={DAY}&end={DAY}")).json()
        await use_tool(api.ada, tool, arguments)
        assert (await api.ada.get(f"{listing}?start={DAY}&end={DAY}")).json() == before, tool


async def test_a_tool_that_fails_changes_nothing(api: Api) -> None:
    result = await call_tool(api.ada, "add_event", {"title": "Sin fecha"})
    assert result["isError"] is True
    assert "starts_on" in result["content"][0]["text"]
    assert "structuredContent" not in result
    assert (await api.ada.get(f"/api/events?start={today()}&end={today()}")).json() == []


# Routines ------------------------------------------------------------------------------------


def catalog_ids(text: str, count: int) -> list[str]:
    """Ids of exercises the catalog has."""
    return [exercise.id for exercise in exercises.search(text, None, None)[:count]]


async def test_create_routine_links_its_exercises_to_the_catalog(api: Api) -> None:
    squat, press = catalog_ids("sentadilla", 1) + catalog_ids("press banca", 1)
    created = await use_tool(
        api.ada,
        "create_routine",
        {
            "name": "Fuerza",
            "weekdays": [3, 1],
            "target_minutes": 45,
            "exercises": [
                {"name": "Sentadilla", "catalog_id": squat, "sets": 3, "reps": "10"},
                {"name": "Press de banca", "catalog_id": press, "load": "40 kg"},
                {"name": "Plancha", "reps": "30 s"},
            ],
        },
    )
    (listed,) = (await api.ada.get("/api/routines")).json()
    assert listed == {**created, "weekdays": [1, 3]}
    assert [e["catalog_id"] for e in listed["exercises"]] == [squat, press, None]
    assert (listed["paused"], listed["target_minutes"]) == (False, 45)


async def test_an_unknown_catalog_id_is_refused_in_words_the_agent_can_read(api: Api) -> None:
    (squat,) = catalog_ids("sentadilla", 1)
    exercise = {"name": "Inventado", "catalog_id": "no-existe"}
    refused = await tool_error(
        api.ada, "create_routine", {"name": "Fuerza", "exercises": [{"name": "Ok"}, exercise]}
    )
    assert "exercises.1.catalog_id" in refused
    assert "no-existe" in refused
    assert "search_exercises" in refused
    assert (await api.ada.get("/api/routines")).json() == []

    body = {"name": "Fuerza", "exercises": [{"name": "Sentadilla", "catalog_id": squat}]}
    routine = (await api.ada.post("/api/routines", json=body)).json()
    full = {**routine["exercises"][0], "catalog_id": "no-existe"}
    refused = await tool_error(
        api.ada, "update_routine", {"routine_id": routine["id"], "exercises": [full]}
    )
    assert "exercises.0.catalog_id" in refused
    assert (await api.ada.get("/api/routines")).json() == [routine]


#: A routine with every field set, as the person may have it.
FULL_ROUTINE: dict[str, Any] = {
    "name": "Tren superior",
    "notes": "Calentar hombros antes.",
    "weekdays": [2, 5],
    "target_minutes": 50,
    "paused": True,
    "pause_note": "Hombro en revisión",
    "position": 3,
}


async def test_update_routine_changes_only_what_it_is_given(api: Api) -> None:
    press, row = catalog_ids("press banca", 1) + catalog_ids("remo", 1)
    exercises_before = [
        {
            "name": "Press de banca",
            "catalog_id": press,
            "sets": 4,
            "reps": "8-10",
            "load": "40 kg",
            "rest_seconds": 120,
            "notes": "Codos cerca.",
        },
        {
            "name": "Remo",
            "catalog_id": row,
            "sets": 3,
            "reps": "12",
            "load": "",
            "rest_seconds": 90,
            "notes": "",
        },
        {
            "name": "Plancha",
            "catalog_id": None,
            "sets": 3,
            "reps": "30 s",
            "load": "",
            "rest_seconds": 60,
            "notes": "",
        },
    ]
    body = {**FULL_ROUTINE, "exercises": exercises_before}
    routine = (await api.ada.post("/api/routines", json=body)).json()
    other = (await api.ada.post("/api/routines", json={"name": "Carrera"})).json()

    async def routines() -> dict[int, dict[str, Any]]:
        return {r["id"]: r for r in (await api.ada.get("/api/routines")).json()}

    # One field: the rest of the routine, its pause and every exercise stay as they were.
    renamed = await use_tool(api.ada, "update_routine", {"routine_id": routine["id"], "name": "TS"})
    now = await routines()
    assert now[routine["id"]] == renamed == {**routine, "name": "TS"}
    assert now[other["id"]] == other

    # The list of exercises, sent whole with one change: only that change is made.
    changed = [*exercises_before]
    changed[1] = {**changed[1], "load": "20 kg"}
    arguments = {"routine_id": routine["id"], "exercises": changed}
    await use_tool(api.ada, "update_routine", arguments)
    assert (await routines())[routine["id"]] == {**routine, "name": "TS", "exercises": changed}

    # Null keeps a field, except target_minutes, which it clears; the pause still stands.
    arguments = {"routine_id": routine["id"], "name": None, "paused": None, "exercises": None}
    assert await use_tool(api.ada, "update_routine", arguments) == (await routines())[routine["id"]]
    assert (await routines())[routine["id"]] == {**routine, "name": "TS", "exercises": changed}

    arguments = {"routine_id": routine["id"], "target_minutes": None}
    cleared = await use_tool(api.ada, "update_routine", arguments)
    assert (cleared["target_minutes"], cleared["paused"], cleared["pause_note"]) == (
        None,
        True,
        "Hombro en revisión",
    )
    assert cleared["exercises"] == changed

    # Each exercise sent says its link to the catalog, so none is dropped by leaving it out.
    unlinked = {k: v for k, v in changed[0].items() if k != "catalog_id"}
    arguments = {"routine_id": routine["id"], "exercises": [unlinked]}
    assert "catalog_id" in await tool_error(api.ada, "update_routine", arguments)
    assert (await routines())[routine["id"]]["exercises"] == changed

    # Unpaused when the person says so, and nothing else moves.
    resumed = await use_tool(
        api.ada, "update_routine", {"routine_id": routine["id"], "paused": False}
    )
    assert resumed == {**cleared, "paused": False}


async def test_create_routine_keeps_every_field_it_is_given(api: Api) -> None:
    (press,) = catalog_ids("press banca", 1)
    exercise = {
        "name": "Press de banca",
        "catalog_id": press,
        "sets": 4,
        "reps": "8-10",
        "load": "40 kg",
        "rest_seconds": 120,
        "notes": "Codos cerca.",
    }
    created = await use_tool(api.ada, "create_routine", {**FULL_ROUTINE, "exercises": [exercise]})
    assert (await api.ada.get("/api/routines")).json() == [created]
    assert {k: v for k, v in created.items() if k != "id"} == {
        **FULL_ROUTINE,
        "exercises": [exercise],
    }


async def test_update_routine_of_no_one_or_of_another_is_not_found(api: Api) -> None:
    routine = (await api.ada.post("/api/routines", json=FULL_ROUTINE)).json()
    change = {"name": "Mía"}
    of_ada = await tool_error(api.bob, "update_routine", {"routine_id": routine["id"], **change})
    nobody = {"routine_id": routine["id"] + 1000, **change}
    assert of_ada == await tool_error(api.bob, "update_routine", nobody)
    assert "not found" in of_ada
    assert (await api.ada.get("/api/routines")).json() == [routine]
    assert (await api.bob.get("/api/routines")).json() == []


def test_the_routine_tools_take_every_field_a_routine_has() -> None:
    """A field the tools did not take would be lost each time a routine is changed."""
    routine = set(training.RoutineInput.model_fields)
    exercise = set(training.Exercise.model_fields)
    assert set(mcp_tools.NewRoutine.model_fields) == routine
    assert set(mcp_tools.RoutineChange.model_fields) == routine | {"routine_id"}
    assert set(mcp_tools.NewRoutineExercise.model_fields) == exercise
    assert set(mcp_tools.RoutineExercise.model_fields) == exercise
    # Changing a routine, each exercise is sent whole.
    schema = mcp_tools.TOOLS["update_routine"].input_schema()
    items = schema["properties"]["exercises"]["anyOf"][0]["items"]
    assert set(items["required"]) == exercise
    assert schema["required"] == ["routine_id"]
