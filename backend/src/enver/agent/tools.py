"""The assistant's tools: the MCP tools (`api/mcp_tools.py`), called in the same process.

Each one is the function an MCP client reaches through `/api/mcp`, so the rules and the isolation
between users are the API's. What the assistant adds on top (tests/test_agent.py):

- It has the tools listed in `ASSISTANT_TOOLS`, and only those: a new MCP tool reaches it when
  someone adds it there, or says in `LEFT_OUT` why it does not.
- Each change is atomic: a tool writes inside a transaction, and what the API refuses (an invalid
  value, a row that is not the caller's) writes nothing and tells the model why, which also sets
  aside a "done" it sent before knowing. A save that has begun is seen through even if the run's
  time ends meanwhile: what is listed as changed is exactly what was kept.
- It only adds. The two tools that would overwrite what a day holds (a meal, a weight) refuse
  when something is there: changing it is the person's, in the app.
- What changed is said by the server, from the row the API saved (`Change`), never by the model.
- The words of an external calendar never reach the model: they come from someone else.
"""

import asyncio
import contextlib
import datetime as dt
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError
from pydantic_ai import ModelRetry, RunContext, Tool
from pydantic_ai.toolsets import FunctionToolset

from ..api import mcp, mcp_tools
from ..api.agenda import Event, Task
from ..api.finance import Transaction
from ..api.mcp_tools import Caller, ToolError
from ..api.meals import Meal, Slot
from ..api.today import Today
from ..api.training import Measurement, Workout

#: What the assistant can use: what it takes to look at a day and write something down in it.
ASSISTANT_TOOLS = (
    "get_day",
    "get_menu",
    "search_recipes",
    "list_routines",
    "add_expense",
    "add_task",
    "add_event",
    "plan_meal",
    "log_workout",
    "log_weight",
)

#: The MCP tools the assistant does not get, and why. They read more of the person than writing
#: a sentence down needs, and what a tool returns goes to the model's provider.
LEFT_OUT = {
    "get_shopping_list": "Nothing the assistant writes down depends on the shopping list.",
    "get_assistant_notes": "Written for an agent that plans; a sentence says what to write down.",
    "read_note": "The person's longer context (their work, a contract) stays out of a quick note.",
    "search_exercises": "It serves building routines, which the assistant does not do.",
    "create_routine": "Building a routine is planning with the person, not writing a sentence down.",
    "update_routine": "It replaces what a routine holds; the assistant only adds, never changes.",
}


class Change(BaseModel):
    """One thing the assistant wrote down, as the API saved it."""

    kind: Literal["expense", "task", "event", "meal", "workout", "weight"]
    #: What it is called: the expense's description, the task, the recipe. Empty for a weight.
    title: str
    #: The day it is for; null for a task without a date.
    day: dt.date | None = None
    #: When an appointment starts, if it has a time.
    time: dt.time | None = None
    #: The amount of an expense.
    amount_cents: int | None = None
    #: Which meal of the day.
    slot: Slot | None = None
    #: How long a workout took, if it was said.
    minutes: int | None = None
    weight_kg: float | None = None


@dataclass
class Deps:
    """What a run works with: who asked, when, and what it has written so far."""

    caller: Caller
    #: Now, where the person lives.
    now: dt.datetime
    #: Their time zone's name, as the profile has it.
    zone: str
    changes: list[Change] = field(default_factory=list)


def _expense(saved: Transaction) -> Change:
    return Change(
        kind="expense", title=saved.description, day=saved.day, amount_cents=saved.amount_cents
    )


def _task(saved: Task) -> Change:
    return Change(kind="task", title=saved.title, day=saved.due_on)


def _event(saved: Event) -> Change:
    return Change(kind="event", title=saved.title, day=saved.starts_on, time=saved.start_time)


def _meal(saved: Meal) -> Change:
    return Change(
        kind="meal", title=saved.recipe_name or saved.title, day=saved.day, slot=saved.slot
    )


def _workout(saved: Workout) -> Change:
    return Change(kind="workout", title=saved.title, day=saved.day, minutes=saved.minutes)


def _weight(saved: Measurement) -> Change:
    return Change(kind="weight", title="", day=saved.day, weight_kg=saved.weight_kg)


#: What each writing tool changed, read from what it saved.
CHANGES: dict[str, Callable[[Any], Change]] = {
    "add_expense": _expense,
    "add_task": _task,
    "add_event": _event,
    "plan_meal": _meal,
    "log_workout": _workout,
    "log_weight": _weight,
}


async def _meal_there(caller: Caller, arguments: Any) -> bool:
    found = await caller.conn.fetchval(
        "SELECT 1 FROM meals WHERE user_id = $1 AND day = $2 AND slot = $3",
        caller.user.id,
        await caller.day(arguments.day),
        arguments.slot,
    )
    return found is not None


async def _weight_there(caller: Caller, arguments: Any) -> bool:
    found = await caller.conn.fetchval(
        """
        SELECT 1 FROM body_measurements
        WHERE user_id = $1 AND day = $2 AND weight_kg IS NOT NULL
        """,
        caller.user.id,
        await caller.day(arguments.day),
    )
    return found is not None


#: For each tool that would replace what a day holds once: whether there is something to replace.
ALREADY_THERE: dict[str, Callable[[Caller, Any], Awaitable[bool]]] = {
    "plan_meal": _meal_there,
    "log_weight": _weight_there,
}

REPLACING_REFUSED = (
    "There is already one for that day, and you cannot replace it: write nothing, and tell the "
    "person that it is already recorded and that they change it in the app."
)


def shown(output: BaseModel) -> dict[str, Any]:
    """What the model reads of a tool's answer. Of a day, only what is the person's own: the
    events of their external calendars are other people's words, read and never copied."""
    if isinstance(output, Today):
        own = [event for event in output.events if event.external is None]
        output = output.model_copy(update={"events": own, "unavailable_calendars": []})
    return output.model_dump(mode="json")


def as_tool(tool: mcp_tools.Tool) -> Tool[Deps]:
    """An MCP tool as one of the agent's, with the same name, description and input schema."""

    async def save(caller: Caller, validated: Any) -> BaseModel:
        async with caller.conn.transaction():
            if tool.replaces and await ALREADY_THERE[tool.name](caller, validated):
                raise ToolError(REPLACING_REFUSED)
            return await tool.run(caller, validated)

    # `ctx` is positional only: an argument the model names `ctx` is one more unknown argument.
    async def call(ctx: RunContext[Deps], /, **arguments: Any) -> dict[str, Any]:
        caller = ctx.deps.caller
        try:
            # Pydantic AI does not check the arguments against a schema given by hand: the
            # tool's own model does, as it does for an MCP client.
            validated = tool.arguments.model_validate(arguments)
            if tool.read_only:
                return shown(await tool.run(caller, validated))
            saving = asyncio.ensure_future(save(caller, validated))
            try:
                output = await asyncio.shield(saving)
            except asyncio.CancelledError:
                # The run was cut short (its time ran out) while this was being saved. It is
                # seen through, so that what the answer lists is exactly what was kept.
                with contextlib.suppress(Exception):
                    ctx.deps.changes.append(CHANGES[tool.name](await saving))
                raise
        # A refusal is always a retry, never a plain failed result: a retry also sets aside a
        # `done` the model sent in the same breath, before knowing that nothing was written.
        except ValidationError as invalid:
            raise ModelRetry(mcp.explain(invalid)) from None
        except ToolError as refused:
            raise ModelRetry(str(refused)) from None
        except HTTPException as refused:  # A route's 404 or 422: the same words as the API's.
            raise ModelRetry(str(refused.detail)) from None
        ctx.deps.changes.append(CHANGES[tool.name](output))
        return shown(output)

    return Tool.from_schema(
        call,
        name=tool.name,
        description=tool.description,
        json_schema=tool.input_schema(),
        takes_ctx=True,
        sequential=True,
    )


#: One connection serves a run, so its tools never overlap (`sequential`).
toolset: FunctionToolset[Deps] = FunctionToolset(
    [as_tool(mcp_tools.TOOLS[name]) for name in ASSISTANT_TOOLS], sequential=True
)
