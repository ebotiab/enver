"""The financial plan: fixed expenses, subscriptions and planned income, in the months they fall in.

A planned amount is what is expected, not what happened: it never counts as spent or collected.
The month's spending and income (`finance.month_spending`) still come only from movements; the
plan sits beside them. Months are `YYYY-MM` in the API and the first day of the month in the
database.
"""

from typing import Annotated, Self

import asyncpg
from fastapi import APIRouter, status
from pydantic import BaseModel, Field, StringConstraints, model_validator

from ..auth.deps import CurrentUser
from ..planning import Frequency, falls_in
from .common import (
    MAX_CENTS,
    MONTH_PATTERN,
    RowId,
    check_category,
    fetch_id,
    first_day,
    not_found,
)
from .deps import ConnectionDep

router = APIRouter(tags=["plan"])

MonthText = Annotated[str, Field(pattern=MONTH_PATTERN, examples=["2026-11"])]


class Recurring(BaseModel):
    """An amount that falls due every month, or once a year, between two months."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    amount_cents: int = Field(gt=0, le=MAX_CENTS)
    #: `monthly` falls in every month; `yearly` once a year, in the month of `start_month`.
    frequency: Frequency = "monthly"
    #: The first month it falls in.
    start_month: MonthText
    #: The last month it can fall in; null while it goes on.
    end_month: MonthText | None = None

    @model_validator(mode="after")
    def _ends_after_it_starts(self) -> Self:
        # The pattern lets year 0 through; a date cannot hold it.
        if "0000" in (self.start_month[:4], (self.end_month or "")[:4]):
            raise ValueError("There is no year 0.")
        if self.end_month is not None and self.end_month < self.start_month:
            raise ValueError("end_month cannot be before start_month.")
        return self

    def falls_in(self, month: str) -> bool:
        return falls_in(self.frequency, self.start_month, self.end_month, month)


class FixedExpenseInput(Recurring):
    category_id: int | None = None


class FixedExpense(FixedExpenseInput):
    id: int


class PlannedExpense(BaseModel):
    """A fixed expense in a month it falls in: expected, not spent."""

    fixed_expense_id: int
    name: str
    amount_cents: int
    category_id: int | None
    frequency: Frequency


async def fixed_expenses(conn: asyncpg.Connection, user_id: int) -> list[FixedExpense]:
    rows = await conn.fetch(
        """
        SELECT id, name, amount_cents, category_id, frequency,
               to_char(start_month, 'YYYY-MM') AS start_month,
               to_char(end_month, 'YYYY-MM') AS end_month
        FROM fixed_expenses
        WHERE user_id = $1
        ORDER BY lower(name), id
        """,
        user_id,
    )
    return [FixedExpense(**dict(row)) for row in rows]


async def planned_expenses(
    conn: asyncpg.Connection, user_id: int, month: str
) -> list[PlannedExpense]:
    """The fixed expenses that fall in `month` (`YYYY-MM`), by name."""
    return [
        PlannedExpense(
            fixed_expense_id=expense.id,
            name=expense.name,
            amount_cents=expense.amount_cents,
            category_id=expense.category_id,
            frequency=expense.frequency,
        )
        for expense in await fixed_expenses(conn, user_id)
        if expense.falls_in(month)
    ]


@router.get("/fixed-expenses")
async def list_fixed_expenses(user: CurrentUser, conn: ConnectionDep) -> list[FixedExpense]:
    """Fixed expenses and subscriptions, by name."""
    return await fixed_expenses(conn, user.id)


@router.post("/fixed-expenses", status_code=status.HTTP_201_CREATED)
async def create_fixed_expense(
    expense: FixedExpenseInput, user: CurrentUser, conn: ConnectionDep
) -> FixedExpense:
    """Add a fixed expense or a subscription. It is planned, never spent: record the movement."""
    await check_category(conn, user.id, expense.category_id)
    expense_id = await fetch_id(
        conn,
        """
        INSERT INTO fixed_expenses
            (user_id, name, amount_cents, category_id, frequency, start_month, end_month)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id
        """,
        user.id,
        expense.name,
        expense.amount_cents,
        expense.category_id,
        expense.frequency,
        first_day(expense.start_month),
        first_day(expense.end_month) if expense.end_month else None,
    )
    return FixedExpense(id=expense_id, **expense.model_dump())


@router.put("/fixed-expenses/{expense_id}")
async def update_fixed_expense(
    expense_id: RowId, expense: FixedExpenseInput, user: CurrentUser, conn: ConnectionDep
) -> FixedExpense:
    await check_category(conn, user.id, expense.category_id)
    updated = await conn.fetchval(
        """
        UPDATE fixed_expenses
        SET name = $3, amount_cents = $4, category_id = $5, frequency = $6,
            start_month = $7, end_month = $8
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        expense_id,
        user.id,
        expense.name,
        expense.amount_cents,
        expense.category_id,
        expense.frequency,
        first_day(expense.start_month),
        first_day(expense.end_month) if expense.end_month else None,
    )
    if updated is None:
        raise not_found("Fixed expense")
    return FixedExpense(id=expense_id, **expense.model_dump())


@router.delete("/fixed-expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_fixed_expense(expense_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a fixed expense. The movements already recorded for it stay."""
    deleted = await conn.fetchval(
        "DELETE FROM fixed_expenses WHERE id = $1 AND user_id = $2 RETURNING id",
        expense_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Fixed expense")


# Planned income ------------------------------------------------------------------------------


class PlannedIncomeInput(Recurring):
    """Income expected (a salary, an extra payment), apart from the income collected."""


class PlannedIncome(PlannedIncomeInput):
    id: int


class ExpectedIncome(BaseModel):
    """Planned income in a month it falls in: expected, not collected."""

    planned_income_id: int
    name: str
    amount_cents: int
    frequency: Frequency


async def planned_incomes(conn: asyncpg.Connection, user_id: int) -> list[PlannedIncome]:
    rows = await conn.fetch(
        """
        SELECT id, name, amount_cents, frequency,
               to_char(start_month, 'YYYY-MM') AS start_month,
               to_char(end_month, 'YYYY-MM') AS end_month
        FROM planned_incomes
        WHERE user_id = $1
        ORDER BY lower(name), id
        """,
        user_id,
    )
    return [PlannedIncome(**dict(row)) for row in rows]


async def expected_income(
    conn: asyncpg.Connection, user_id: int, month: str
) -> list[ExpectedIncome]:
    """The planned income that falls in `month` (`YYYY-MM`), by name."""
    return [
        ExpectedIncome(
            planned_income_id=income.id,
            name=income.name,
            amount_cents=income.amount_cents,
            frequency=income.frequency,
        )
        for income in await planned_incomes(conn, user_id)
        if income.falls_in(month)
    ]


@router.get("/planned-incomes")
async def list_planned_incomes(user: CurrentUser, conn: ConnectionDep) -> list[PlannedIncome]:
    """Planned income, by name."""
    return await planned_incomes(conn, user.id)


@router.post("/planned-incomes", status_code=status.HTTP_201_CREATED)
async def create_planned_income(
    income: PlannedIncomeInput, user: CurrentUser, conn: ConnectionDep
) -> PlannedIncome:
    """Add planned income. It is expected, never collected: record the movement when it comes."""
    income_id = await fetch_id(
        conn,
        """
        INSERT INTO planned_incomes (user_id, name, amount_cents, frequency, start_month, end_month)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id
        """,
        user.id,
        income.name,
        income.amount_cents,
        income.frequency,
        first_day(income.start_month),
        first_day(income.end_month) if income.end_month else None,
    )
    return PlannedIncome(id=income_id, **income.model_dump())


@router.put("/planned-incomes/{income_id}")
async def update_planned_income(
    income_id: RowId, income: PlannedIncomeInput, user: CurrentUser, conn: ConnectionDep
) -> PlannedIncome:
    updated = await conn.fetchval(
        """
        UPDATE planned_incomes
        SET name = $3, amount_cents = $4, frequency = $5, start_month = $6, end_month = $7
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        income_id,
        user.id,
        income.name,
        income.amount_cents,
        income.frequency,
        first_day(income.start_month),
        first_day(income.end_month) if income.end_month else None,
    )
    if updated is None:
        raise not_found("Planned income")
    return PlannedIncome(id=income_id, **income.model_dump())


@router.delete("/planned-incomes/{income_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_planned_income(income_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete planned income. The income already collected stays."""
    deleted = await conn.fetchval(
        "DELETE FROM planned_incomes WHERE id = $1 AND user_id = $2 RETURNING id",
        income_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Planned income")
