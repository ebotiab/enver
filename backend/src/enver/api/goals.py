"""Savings goals: an amount to have by a date, and how much is left.

What is saved comes from an account's latest valuation when the goal has one (the reserve lives
there), and otherwise from `saved_cents`, noted by hand. Nothing here moves money: a goal only
reads what the accounts are worth.
"""

import datetime as dt
from typing import Annotated

import asyncpg
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, StringConstraints

from ..auth.deps import CurrentUser
from ..planning import monthly_needed, months_until
from .common import MAX_CENTS, RowId, fetch_id, not_found
from .deps import ConnectionDep
from .profile import today_for

router = APIRouter(tags=["goals"])


class SavingsGoalInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    target_cents: int = Field(gt=0, le=MAX_CENTS)
    #: The day to have it by.
    target_day: dt.date
    #: The account the savings are in: its latest valuation is what is saved.
    account_id: int | None = None
    #: What is saved, noted by hand; only counts while the goal has no account.
    saved_cents: int = Field(default=0, ge=0, le=MAX_CENTS)


class SavingsGoal(SavingsGoalInput):
    id: int
    #: What is saved: the account's latest valuation (zero before the first, and for an account
    #: that has become a debt), or `saved_cents`.
    current_cents: int
    #: What is left to save; zero once the goal is reached.
    remaining_cents: int
    #: The months to save in, this one and the target's included; null once the day has passed.
    months_left: int | None
    #: What to put aside each month to arrive on time; null when reached or past its day.
    monthly_cents: int | None


async def _check_account(conn: asyncpg.Connection, user_id: int, account_id: int | None) -> None:
    """404 unless the account is the user's; 422 if it is a debt, which holds no savings."""
    if account_id is None:
        return
    kind = await conn.fetchval(
        "SELECT kind FROM accounts WHERE id = $1 AND user_id = $2", account_id, user_id
    )
    if kind is None:
        raise not_found("Account")
    if kind == "debt":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "A debt account holds no savings."
        )


async def _goals(
    conn: asyncpg.Connection, user_id: int, goal_id: int | None = None
) -> list[SavingsGoal]:
    rows = await conn.fetch(
        """
        SELECT g.id, g.name, g.target_cents, g.target_day, g.account_id, g.saved_cents,
               CASE WHEN g.account_id IS NULL THEN g.saved_cents
                    WHEN a.kind = 'debt' THEN 0
                    ELSE COALESCE(v.value_cents, 0) END AS current_cents
        FROM savings_goals g
        -- The account is read only if it is the goal owner's, whatever was written.
        LEFT JOIN accounts a ON a.id = g.account_id AND a.user_id = g.user_id
        LEFT JOIN LATERAL (
            SELECT value_cents FROM account_values
            WHERE account_id = a.id ORDER BY day DESC LIMIT 1
        ) v ON true
        WHERE g.user_id = $1 AND ($2::BIGINT IS NULL OR g.id = $2)
        ORDER BY g.target_day, g.id
        """,
        user_id,
        goal_id,
    )
    today = await today_for(conn, user_id)
    goals = []
    for row in rows:
        remaining = max(row["target_cents"] - row["current_cents"], 0)
        months = months_until(today, row["target_day"])
        goals.append(
            SavingsGoal(
                **dict(row),
                remaining_cents=remaining,
                months_left=months,
                monthly_cents=monthly_needed(remaining, months),
            )
        )
    return goals


async def _goal(conn: asyncpg.Connection, user_id: int, goal_id: int) -> SavingsGoal:
    goals = await _goals(conn, user_id, goal_id)
    if not goals:
        raise not_found("Savings goal")
    return goals[0]


@router.get("/savings-goals")
async def list_savings_goals(user: CurrentUser, conn: ConnectionDep) -> list[SavingsGoal]:
    """Savings goals, the nearest day first, with how much is left."""
    return await _goals(conn, user.id)


@router.post("/savings-goals", status_code=status.HTTP_201_CREATED)
async def create_savings_goal(
    goal: SavingsGoalInput, user: CurrentUser, conn: ConnectionDep
) -> SavingsGoal:
    await _check_account(conn, user.id, goal.account_id)
    goal_id = await fetch_id(
        conn,
        """
        INSERT INTO savings_goals (user_id, name, target_cents, target_day, account_id, saved_cents)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id
        """,
        user.id,
        goal.name,
        goal.target_cents,
        goal.target_day,
        goal.account_id,
        goal.saved_cents,
    )
    return await _goal(conn, user.id, goal_id)


@router.put("/savings-goals/{goal_id}")
async def update_savings_goal(
    goal_id: RowId, goal: SavingsGoalInput, user: CurrentUser, conn: ConnectionDep
) -> SavingsGoal:
    await _check_account(conn, user.id, goal.account_id)
    updated = await conn.fetchval(
        """
        UPDATE savings_goals
        SET name = $3, target_cents = $4, target_day = $5, account_id = $6, saved_cents = $7
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        goal_id,
        user.id,
        goal.name,
        goal.target_cents,
        goal.target_day,
        goal.account_id,
        goal.saved_cents,
    )
    if updated is None:
        raise not_found("Savings goal")
    return await _goal(conn, user.id, goal_id)


@router.delete("/savings-goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_savings_goal(goal_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a goal. Its account and what it is worth stay."""
    deleted = await conn.fetchval(
        "DELETE FROM savings_goals WHERE id = $1 AND user_id = $2 RETURNING id", goal_id, user.id
    )
    if deleted is None:
        raise not_found("Savings goal")
