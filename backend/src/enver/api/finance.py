"""Finance: accounts with their valuations, spending categories, movements and the monthly summary.

Amounts are integers in cents of the profile's currency. Recording a movement never changes an
account's value: valuations are entered on their own, and nothing here moves money.

An expense can be shared in equal parts between several people (the shared-expenses module, off
until the profile turns it on). It keeps its whole amount, and only one's own share
(`own_amount_cents` in the database, `own_cents` here) counts as spending: in the month, its
categories, the year and the home screen.
"""

import datetime as dt
from typing import Annotated, Literal

import asyncpg
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator

from .. import bank_csv
from ..auth.deps import CurrentUser
from .common import (
    MAX_CENTS,
    MONTH_PATTERN,
    RowId,
    fetch_id,
    fetch_one,
    month_range,
    not_found,
)
from .deps import ConnectionDep
from .plan import ExpectedIncome, PlannedExpense, expected_income, planned_expenses
from .profile import ensure_profile, today_for

router = APIRouter(tags=["finance"])

AccountKind = Literal["cash", "investment", "pension", "crypto", "property", "debt", "other"]
TransactionKind = Literal["expense", "income", "refund", "investment", "withdrawal", "transfer"]
CategoryKind = Literal["expense", "income"]
Month = Annotated[str, Query(pattern=MONTH_PATTERN, description="`YYYY-MM`. Default: this month.")]

# Accounts ------------------------------------------------------------------------------------


class AccountInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    institution: str = Field(default="", max_length=120)
    #: `debt` is subtracted from the net worth; its value is entered as a positive amount.
    kind: AccountKind = "cash"
    #: An archived account keeps its history and leaves the net worth.
    archived: bool = False


class Account(AccountInput):
    id: int
    #: Latest valuation, if any.
    value_cents: int | None
    value_day: dt.date | None
    approximate: bool
    #: The day of its latest imported movement (`source` "csv"), if it has any: where the next
    #: file of the bank should start.
    imported_until: dt.date | None = None
    #: What was put into it: its linked `investment` movements minus its linked `withdrawal`
    #: ones. Null while no such movement is linked to it: unknown, not zero.
    contributed_cents: int | None = None


class ValuationInput(BaseModel):
    value_cents: int = Field(ge=0, le=MAX_CENTS)
    approximate: bool = False


class Valuation(ValuationInput):
    day: dt.date


async def _owned_account(conn: asyncpg.Connection, user_id: int, account_id: int | None) -> None:
    """404 unless the account is the user's (or none is given)."""
    if account_id is None:
        return
    owned = await conn.fetchval(
        "SELECT id FROM accounts WHERE id = $1 AND user_id = $2", account_id, user_id
    )
    if owned is None:
        raise not_found("Account")


@router.get("/accounts")
async def list_accounts(user: CurrentUser, conn: ConnectionDep) -> list[Account]:
    """Every account with its latest valuation."""
    rows = await conn.fetch(
        """
        SELECT a.id, a.name, a.institution, a.kind, a.archived_at IS NOT NULL AS archived,
               v.value_cents, v.day AS value_day, COALESCE(v.approximate, false) AS approximate,
               (SELECT max(t.day) FROM transactions t
                WHERE t.account_id = a.id AND t.user_id = a.user_id AND t.source = 'csv'
                  -- What a bank's file says went into a fund is linked to the fund as a
                  -- contribution: that is not a file of the fund's.
                  AND NOT (a.kind IN ('investment', 'pension', 'crypto')
                           AND t.kind IN ('investment', 'withdrawal'))
               ) AS imported_until,
               (SELECT SUM(CASE WHEN t.kind = 'investment' THEN t.amount_cents
                                ELSE -t.amount_cents END)::BIGINT
                FROM transactions t
                WHERE t.account_id = a.id AND t.user_id = a.user_id
                  AND t.kind IN ('investment', 'withdrawal')
               ) AS contributed_cents
        FROM accounts a
        LEFT JOIN LATERAL (
            SELECT value_cents, day, approximate FROM account_values
            WHERE account_id = a.id ORDER BY day DESC LIMIT 1
        ) v ON true
        WHERE a.user_id = $1
        ORDER BY a.archived_at IS NOT NULL, v.value_cents DESC NULLS LAST, a.id
        """,
        user.id,
    )
    return [Account(**dict(row)) for row in rows]


@router.post("/accounts", status_code=status.HTTP_201_CREATED)
async def create_account(account: AccountInput, user: CurrentUser, conn: ConnectionDep) -> Account:
    account_id = await fetch_id(
        conn,
        """
        INSERT INTO accounts (user_id, name, institution, kind, archived_at)
        VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END)
        RETURNING id
        """,
        user.id,
        account.name.strip(),
        account.institution.strip(),
        account.kind,
        account.archived,
    )
    return Account(
        id=account_id, value_cents=None, value_day=None, approximate=False, **account.model_dump()
    )


@router.put("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
async def update_account(
    account_id: RowId, account: AccountInput, user: CurrentUser, conn: ConnectionDep
) -> None:
    updated = await conn.fetchval(
        """
        UPDATE accounts
        SET name = $3, institution = $4, kind = $5,
            archived_at = CASE WHEN $6 THEN COALESCE(archived_at, now()) END
        WHERE id = $1 AND user_id = $2
        RETURNING id
        """,
        account_id,
        user.id,
        account.name.strip(),
        account.institution.strip(),
        account.kind,
        account.archived,
    )
    if updated is None:
        raise not_found("Account")


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(account_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete an account and its valuations. Archive it instead to keep the history."""
    deleted = await conn.fetchval(
        "DELETE FROM accounts WHERE id = $1 AND user_id = $2 RETURNING id", account_id, user.id
    )
    if deleted is None:
        raise not_found("Account")


@router.get("/accounts/{account_id}/values")
async def list_valuations(
    account_id: RowId, user: CurrentUser, conn: ConnectionDep
) -> list[Valuation]:
    """The account's valuations, oldest first."""
    await _owned_account(conn, user.id, account_id)
    rows = await conn.fetch(
        "SELECT day, value_cents, approximate FROM account_values WHERE account_id = $1 ORDER BY day",
        account_id,
    )
    return [Valuation(**dict(row)) for row in rows]


@router.put("/accounts/{account_id}/values/{day}")
async def save_valuation(
    account_id: RowId,
    day: dt.date,
    valuation: ValuationInput,
    user: CurrentUser,
    conn: ConnectionDep,
) -> Valuation:
    """Record what the account was worth on a day (one valuation per day)."""
    await _owned_account(conn, user.id, account_id)
    await conn.execute(
        """
        INSERT INTO account_values (account_id, day, value_cents, approximate)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (account_id, day) DO UPDATE
        SET value_cents = EXCLUDED.value_cents, approximate = EXCLUDED.approximate
        """,
        account_id,
        day,
        valuation.value_cents,
        valuation.approximate,
    )
    return Valuation(day=day, **valuation.model_dump())


class AccountValue(ValuationInput):
    account_id: int = Field(ge=1, le=2**63 - 1)


class ValuesInput(BaseModel):
    values: list[AccountValue] = Field(min_length=1, max_length=200)


@router.put("/account-values/{day}", status_code=status.HTTP_204_NO_CONTENT)
async def save_valuations(
    day: dt.date, request: ValuesInput, user: CurrentUser, conn: ConnectionDep
) -> None:
    """Record what several accounts were worth on a day, all or none.

    The same as saving each one on its own (one valuation per account and day; saving the day
    again replaces it). 404 if any of the accounts is not the user's.
    """
    ids = {value.account_id for value in request.values}
    owned = await conn.fetchval(
        "SELECT count(*) FROM accounts WHERE user_id = $1 AND id = ANY($2::BIGINT[])",
        user.id,
        list(ids),
    )
    if owned != len(ids):
        raise not_found("Account")
    async with conn.transaction():
        await conn.executemany(
            """
            INSERT INTO account_values (account_id, day, value_cents, approximate)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (account_id, day) DO UPDATE
            SET value_cents = EXCLUDED.value_cents, approximate = EXCLUDED.approximate
            """,
            [
                (value.account_id, day, value.value_cents, value.approximate)
                for value in request.values
            ],
        )


@router.delete("/accounts/{account_id}/values/{day}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_valuation(
    account_id: RowId, day: dt.date, user: CurrentUser, conn: ConnectionDep
) -> None:
    await _owned_account(conn, user.id, account_id)
    deleted = await conn.fetchval(
        "DELETE FROM account_values WHERE account_id = $1 AND day = $2 RETURNING day",
        account_id,
        day,
    )
    if deleted is None:
        raise not_found("Valuation")


# Categories ----------------------------------------------------------------------------------


class CategoryInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    #: What you plan to spend on it each month; omit for no budget.
    monthly_budget_cents: int | None = Field(default=None, ge=0, le=MAX_CENTS)
    position: int = Field(default=0, ge=0, le=10_000)
    archived: bool = False
    #: What it files: spending (expenses and refunds) or income. Set when it is created; a
    #: change leaves it as it was.
    kind: CategoryKind = "expense"


class Category(CategoryInput):
    id: int


def _duplicate_category() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "There is already a category with that name.")


@router.get("/categories")
async def list_categories(
    user: CurrentUser,
    conn: ConnectionDep,
    kind: Annotated[
        CategoryKind, Query(description="Which categories: of spending (default) or of income.")
    ] = "expense",
) -> list[Category]:
    """The categories of one kind. A new account starts with a few of each (`defaults.py`)."""
    await ensure_profile(conn, user.id)
    rows = await conn.fetch(
        """
        SELECT id, name, monthly_budget_cents, position, archived_at IS NOT NULL AS archived, kind
        FROM categories WHERE user_id = $1 AND kind = $2
        ORDER BY archived_at IS NOT NULL, position, id
        """,
        user.id,
        kind,
    )
    return [Category(**dict(row)) for row in rows]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
async def create_category(
    category: CategoryInput, user: CurrentUser, conn: ConnectionDep
) -> Category:
    try:
        category_id = await fetch_id(
            conn,
            """
            INSERT INTO categories (user_id, name, monthly_budget_cents, position, archived_at,
                                    kind)
            VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END, $6)
            RETURNING id
            """,
            user.id,
            category.name.strip(),
            category.monthly_budget_cents,
            category.position,
            category.archived,
            category.kind,
        )
    except asyncpg.UniqueViolationError:
        raise _duplicate_category() from None
    return Category(id=category_id, **category.model_dump())


@router.put("/categories/{category_id}")
async def update_category(
    category_id: RowId, category: CategoryInput, user: CurrentUser, conn: ConnectionDep
) -> Category:
    try:
        kind = await conn.fetchval(
            """
            UPDATE categories
            SET name = $3, monthly_budget_cents = $4, position = $5,
                archived_at = CASE WHEN $6 THEN COALESCE(archived_at, now()) END
            WHERE id = $1 AND user_id = $2
            RETURNING kind
            """,
            category_id,
            user.id,
            category.name.strip(),
            category.monthly_budget_cents,
            category.position,
            category.archived,
        )
    except asyncpg.UniqueViolationError:
        raise _duplicate_category() from None
    if kind is None:
        raise not_found("Category")
    return Category(id=category_id, **category.model_dump(exclude={"kind"}), kind=kind)


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(category_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Delete a category. Its movements stay, without a category."""
    deleted = await conn.fetchval(
        "DELETE FROM categories WHERE id = $1 AND user_id = $2 RETURNING id", category_id, user.id
    )
    if deleted is None:
        raise not_found("Category")


# Transactions --------------------------------------------------------------------------------


class TransactionInput(BaseModel):
    day: dt.date
    description: str = Field(min_length=1, max_length=200)
    #: Always positive: `kind` says what it means.
    amount_cents: int = Field(gt=0, le=MAX_CENTS)
    #: Only `expense` (minus `refund`) counts as spending; `investment`, `withdrawal` and
    #: `transfer` move money without spending it.
    kind: TransactionKind = "expense"
    category_id: int | None = None
    account: str = Field(default="", max_length=120)
    #: The account of the person it went through, if they said; null otherwise. Left out of a
    #: change, the movement keeps the one it had.
    account_id: int | None = None
    #: Where the movement came from: `manual`, `csv`, `agent`…
    source: str = Field(default="manual", max_length=40)
    #: An expense shared in equal parts between this many people, oneself included; null when
    #: not shared. Only one's own share counts as spending.
    split_count: int | None = Field(default=None, ge=2, le=20)
    #: Of a shared expense: whether one paid the whole amount (the others owe their shares) or
    #: someone else did (one owes one's own share). Always true when not shared.
    paid_by_me: bool = True
    #: Of a shared expense: the shares have been paid back, nothing is pending. Always false when
    #: not shared.
    settled: bool = False

    @model_validator(mode="after")
    def _shared_only_if_expense(self) -> TransactionInput:
        if self.split_count is None:
            self.paid_by_me, self.settled = True, False
        elif self.kind != "expense":
            raise ValueError("Only an expense can be shared.")
        return self


async def _check_filing(
    conn: asyncpg.Connection, user_id: int, transaction: TransactionInput
) -> None:
    """404 unless the category is the user's; 422 unless it is of the movement's kind.

    An income goes under an income category and nothing else does: a spending category on an
    income, or an income one on an expense, would count where it does not belong.
    """
    if transaction.category_id is None:
        return
    kind = await conn.fetchval(
        "SELECT kind FROM categories WHERE id = $1 AND user_id = $2",
        transaction.category_id,
        user_id,
    )
    if kind is None:
        raise not_found("Category")
    if (kind == "income") != (transaction.kind == "income"):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "An income takes an income category, and only an income does.",
        )


class Transaction(TransactionInput):
    id: int
    #: What counts as one's own: the whole amount, or one's share of a shared expense (rounded
    #: to the cent).
    own_cents: int


@router.get("/transactions")
async def list_transactions(
    user: CurrentUser, conn: ConnectionDep, month: Month | None = None
) -> list[Transaction]:
    """The movements of a month, newest first."""
    start, end = month_range(month or f"{await today_for(conn, user.id):%Y-%m}")
    rows = await conn.fetch(
        """
        SELECT id, day, description, amount_cents, kind, category_id, account, account_id,
               source, split_count, paid_by_me, settled, own_amount_cents AS own_cents
        FROM transactions
        WHERE user_id = $1 AND day >= $2 AND day < $3
        ORDER BY day DESC, id DESC
        """,
        user.id,
        start,
        end,
    )
    return [Transaction(**dict(row)) for row in rows]


@router.post("/transactions", status_code=status.HTTP_201_CREATED)
async def create_transaction(
    transaction: TransactionInput, user: CurrentUser, conn: ConnectionDep
) -> Transaction:
    await _check_filing(conn, user.id, transaction)
    await _owned_account(conn, user.id, transaction.account_id)
    row = await fetch_one(
        conn,
        """
        INSERT INTO transactions (user_id, day, description, amount_cents, kind, category_id,
                                  account, source, split_count, paid_by_me, settled,
                                  account_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING id, own_amount_cents
        """,
        user.id,
        transaction.day,
        transaction.description.strip(),
        transaction.amount_cents,
        transaction.kind,
        transaction.category_id,
        transaction.account,
        transaction.source,
        transaction.split_count,
        transaction.paid_by_me,
        transaction.settled,
        transaction.account_id,
    )
    return Transaction(
        id=row["id"],
        own_cents=row["own_amount_cents"],
        **transaction.model_dump(exclude={"description"}),
        description=transaction.description.strip(),
    )


@router.put("/transactions/{transaction_id}")
async def update_transaction(
    transaction_id: RowId,
    transaction: TransactionInput,
    user: CurrentUser,
    conn: ConnectionDep,
) -> Transaction:
    await _check_filing(conn, user.id, transaction)
    await _owned_account(conn, user.id, transaction.account_id)
    row = await conn.fetchrow(
        """
        UPDATE transactions
        SET day = $3, description = $4, amount_cents = $5, kind = $6, category_id = $7,
            account = $8, source = $9, split_count = $10, paid_by_me = $11, settled = $12,
            account_id = CASE WHEN $14 THEN $13 ELSE account_id END
        WHERE id = $1 AND user_id = $2
        RETURNING own_amount_cents, account_id
        """,
        transaction_id,
        user.id,
        transaction.day,
        transaction.description.strip(),
        transaction.amount_cents,
        transaction.kind,
        transaction.category_id,
        transaction.account,
        transaction.source,
        transaction.split_count,
        transaction.paid_by_me,
        transaction.settled,
        transaction.account_id,
        # A client from before movements had accounts does not send the field: it must not
        # unlink what it edits. Sending null is what unlinks.
        "account_id" in transaction.model_fields_set,
    )
    if row is None:
        raise not_found("Transaction")
    return Transaction(
        id=transaction_id,
        own_cents=row["own_amount_cents"],
        **transaction.model_dump(exclude={"description", "account_id"}),
        account_id=row["account_id"],
        description=transaction.description.strip(),
    )


@router.delete("/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_transaction(transaction_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    deleted = await conn.fetchval(
        "DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING id",
        transaction_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Transaction")


# Importing from a bank's CSV -------------------------------------------------------------------


class CsvFile(BaseModel):
    #: The file's content as text (CSV or TSV, as the bank exports it).
    text: str = Field(max_length=bank_csv.MAX_CHARS)


class ImportCandidate(BaseModel):
    #: Line of the file (1 is the header).
    line: int
    day: dt.date
    description: str
    amount_cents: int
    kind: TransactionKind
    #: Proposed only when clear; otherwise null.
    category_id: int | None
    #: The currency the file gives, when it says.
    currency: str | None
    #: The currency is not the profile's: the amount would be wrong as it is.
    other_currency: bool
    #: A movement with the same day, amount and description is already there.
    duplicate: bool
    #: Whether to import it unless the person says otherwise.
    selected: bool


class ImportPreview(BaseModel):
    rows: list[ImportCandidate]
    #: Rows left out because they did not happen (pending, reverted…) or move nothing.
    skipped: int


class ImportLine(BaseModel):
    day: dt.date
    description: str = Field(min_length=1, max_length=200)
    amount_cents: int = Field(gt=0, le=MAX_CENTS)
    kind: TransactionKind = "expense"
    category_id: int | None = None
    account: str = Field(default="", max_length=120)


class ImportRequest(BaseModel):
    rows: list[ImportLine] = Field(min_length=1, max_length=bank_csv.MAX_ROWS)
    #: The account of the person the file is of: every row is linked to it. Null: to none.
    account_id: int | None = None


class ImportResult(BaseModel):
    imported: int


@router.post("/transactions/import/preview")
async def preview_import(file: CsvFile, user: CurrentUser, conn: ConnectionDep) -> ImportPreview:
    """Read a bank's CSV and say what importing it would add. Saves nothing.

    A file that cannot be imported answers 422 with `detail.code`: `unreadable`, `empty`,
    `missing_columns` (`detail.missing` names them), `too_many_rows`, `bad_date` or `bad_amount`
    (`detail.line` points at the line).
    """
    try:
        parsed = bank_csv.parse(file.text)
    except bank_csv.CsvError as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            {
                "code": error.code,
                "message": str(error),
                "line": error.line,
                "missing": error.missing,
            },
        ) from None
    profile = await ensure_profile(conn, user.id)
    categories = await conn.fetch(
        "SELECT id, name, kind FROM categories WHERE user_id = $1 AND archived_at IS NULL", user.id
    )
    # What is remembered of each description: the category of the movement written down last
    # (not the one with the latest day: an older file imported today is today's choice), so a
    # choice the person changed is the one proposed from then on.
    history: dict[str, int] = {}
    for row in await conn.fetch(
        "SELECT description, category_id FROM transactions"
        " WHERE user_id = $1 AND category_id IS NOT NULL ORDER BY id",
        user.id,
    ):
        history[bank_csv.normalize(row["description"])] = row["category_id"]
    existing: set[tuple[dt.date, str, int]] = set()
    if parsed.rows:
        existing = {
            bank_csv.duplicate_key(row["day"], row["description"], row["amount_cents"])
            for row in await conn.fetch(
                "SELECT day, description, amount_cents FROM transactions"
                " WHERE user_id = $1 AND day BETWEEN $2 AND $3",
                user.id,
                min(r.day for r in parsed.rows),
                max(r.day for r in parsed.rows),
            )
        }
    # An income is proposed an income category and spending a spending one, never the other.
    names: dict[str, dict[str, int]] = {"expense": {}, "income": {}}
    for row in categories:
        names[row["kind"]][row["name"]] = row["id"]
    candidates = []
    for row in parsed.rows:
        duplicate = bank_csv.duplicate_key(row.day, row.description, row.amount_cents) in existing
        other_currency = row.currency is not None and row.currency != profile["currency"]
        offered = names["income"] if row.kind == "income" else names["expense"]
        categorized = row.kind in ("expense", "refund", "income")
        candidates.append(
            ImportCandidate(
                line=row.line,
                day=row.day,
                description=row.description,
                amount_cents=row.amount_cents,
                kind=row.kind,
                category_id=bank_csv.propose_category(
                    row.category, row.description, offered, history
                )
                if categorized
                else None,
                currency=row.currency,
                other_currency=other_currency,
                duplicate=duplicate,
                selected=not duplicate and not other_currency,
            )
        )
    return ImportPreview(rows=candidates, skipped=parsed.skipped)


@router.post("/transactions/import", status_code=status.HTTP_201_CREATED)
async def import_transactions(
    request: ImportRequest, user: CurrentUser, conn: ConnectionDep
) -> ImportResult:
    """Save the chosen rows of a preview as movements with `source = "csv"`: all or none.

    No account's value changes: valuations are only entered on their own.
    """
    category_ids = {row.category_id for row in request.rows if row.category_id is not None}
    kinds = {
        row["id"]: row["kind"]
        for row in await conn.fetch(
            "SELECT id, kind FROM categories WHERE user_id = $1 AND id = ANY($2::BIGINT[])",
            user.id,
            list(category_ids),
        )
    }
    if len(kinds) != len(category_ids):
        raise not_found("Category")
    for row in request.rows:
        if row.category_id is not None and (kinds[row.category_id] == "income") != (
            row.kind == "income"
        ):
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "An income takes an income category, and only an income does.",
            )
    await _owned_account(conn, user.id, request.account_id)
    async with conn.transaction():
        await conn.executemany(
            """
            INSERT INTO transactions (user_id, day, description, amount_cents, kind, category_id,
                                      account, source, account_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, 'csv', $8)
            """,
            [
                (
                    user.id,
                    row.day,
                    row.description.strip(),
                    row.amount_cents,
                    row.kind,
                    row.category_id,
                    row.account,
                    request.account_id,
                )
                for row in request.rows
            ],
        )
    return ImportResult(imported=len(request.rows))


# Summary -------------------------------------------------------------------------------------


class NetWorthPoint(BaseModel):
    day: dt.date
    value_cents: int
    #: The part of it held in each of these kinds of account that day. The rest (crypto,
    #: property, other, minus the debts) is `value_cents` less the three.
    cash_cents: int = 0
    investment_cents: int = 0
    pension_cents: int = 0


class CategorySpending(BaseModel):
    #: Null gathers the spending without a category.
    category_id: int | None
    name: str
    spent_cents: int
    budget_cents: int | None


class MonthSpending(BaseModel):
    month: str
    #: Expenses minus refunds; of a shared expense, only one's own share.
    spent_cents: int
    income_cents: int
    #: Sum of the categories' monthly budgets; null when none has one.
    budget_cents: int | None
    by_category: list[CategorySpending]
    #: The fixed expenses and subscriptions that fall in the month. Planned, not spent: only a
    #: movement counts as spent.
    planned: list[PlannedExpense]
    planned_cents: int
    #: The planned income that falls in the month, apart from `income_cents` (collected).
    planned_income: list[ExpectedIncome]
    #: Null when no income is planned for the month: the month's budget is unknown, not zero.
    planned_income_cents: int | None
    #: What the planned income leaves once the fixed expenses are paid; null while unknown.
    available_cents: int | None


class FinanceSummary(BaseModel):
    assets_cents: int
    debts_cents: int
    net_worth_cents: int
    #: Net worth on each day a valuation was recorded, with every account at its latest value then.
    history: list[NetWorthPoint]
    spending: MonthSpending


async def month_spending(conn: asyncpg.Connection, user_id: int, month: str) -> MonthSpending:
    start, end = month_range(month)
    rows = await conn.fetch(
        """
        SELECT c.id AS category_id, c.name, c.monthly_budget_cents AS budget_cents,
               COALESCE(SUM(CASE t.kind WHEN 'expense' THEN t.own_amount_cents
                                        WHEN 'refund' THEN -t.own_amount_cents END), 0)::BIGINT AS spent_cents
        FROM categories c
        LEFT JOIN transactions t
               ON t.category_id = c.id AND t.day >= $2 AND t.day < $3
              AND t.kind IN ('expense', 'refund')
        WHERE c.user_id = $1 AND c.kind = 'expense'
        GROUP BY c.id
        HAVING c.archived_at IS NULL OR COUNT(t.id) > 0
        ORDER BY c.position, c.id
        """,
        user_id,
        start,
        end,
    )
    totals = await fetch_one(
        conn,
        """
        SELECT
            COALESCE(SUM(CASE kind WHEN 'expense' THEN own_amount_cents
                                   WHEN 'refund' THEN -own_amount_cents END), 0)::BIGINT AS spent,
            COALESCE(SUM(amount_cents) FILTER (WHERE kind = 'income'), 0)::BIGINT AS income,
            COALESCE(SUM(CASE kind WHEN 'expense' THEN own_amount_cents
                                   WHEN 'refund' THEN -own_amount_cents END)
                     FILTER (WHERE category_id IS NULL), 0)::BIGINT AS uncategorized
        FROM transactions
        WHERE user_id = $1 AND day >= $2 AND day < $3
        """,
        user_id,
        start,
        end,
    )
    by_category = [CategorySpending(**dict(row)) for row in rows]
    if totals["uncategorized"]:
        by_category.append(
            CategorySpending(
                category_id=None,
                name="Sin categoría",
                spent_cents=totals["uncategorized"],
                budget_cents=None,
            )
        )
    budgets = [c.budget_cents for c in by_category if c.budget_cents is not None]
    planned = await planned_expenses(conn, user_id, month)
    planned_cents = sum(expense.amount_cents for expense in planned)
    income = await expected_income(conn, user_id, month)
    income_cents = sum(item.amount_cents for item in income) if income else None
    return MonthSpending(
        month=month,
        spent_cents=totals["spent"],
        income_cents=totals["income"],
        budget_cents=sum(budgets) if budgets else None,
        by_category=by_category,
        planned=planned,
        planned_cents=planned_cents,
        planned_income=income,
        planned_income_cents=income_cents,
        available_cents=None if income_cents is None else income_cents - planned_cents,
    )


@router.get("/finance/summary")
async def finance_summary(
    user: CurrentUser, conn: ConnectionDep, month: Month | None = None
) -> FinanceSummary:
    """Net worth now and over time, and the month's spending against its budgets."""
    month = month or f"{await today_for(conn, user.id):%Y-%m}"
    history = await conn.fetch(
        """
        WITH days AS (
            SELECT DISTINCT v.day
            FROM account_values v
            JOIN accounts a ON a.id = v.account_id
            WHERE a.user_id = $1 AND a.archived_at IS NULL
        )
        SELECT d.day,
               SUM(CASE WHEN a.kind = 'debt' THEN -latest.value_cents ELSE latest.value_cents END)::BIGINT
                   AS value_cents,
               COALESCE(SUM(latest.value_cents) FILTER (WHERE a.kind = 'cash'), 0)::BIGINT
                   AS cash_cents,
               COALESCE(SUM(latest.value_cents) FILTER (WHERE a.kind = 'investment'), 0)::BIGINT
                   AS investment_cents,
               COALESCE(SUM(latest.value_cents) FILTER (WHERE a.kind = 'pension'), 0)::BIGINT
                   AS pension_cents
        FROM days d
        JOIN accounts a ON a.user_id = $1 AND a.archived_at IS NULL
        JOIN LATERAL (
            SELECT value_cents FROM account_values
            WHERE account_id = a.id AND day <= d.day
            ORDER BY day DESC LIMIT 1
        ) latest ON true
        GROUP BY d.day
        ORDER BY d.day
        """,
        user.id,
    )
    totals = await fetch_one(
        conn,
        """
        SELECT
            COALESCE(SUM(latest.value_cents) FILTER (WHERE a.kind <> 'debt'), 0)::BIGINT AS assets,
            COALESCE(SUM(latest.value_cents) FILTER (WHERE a.kind = 'debt'), 0)::BIGINT AS debts
        FROM accounts a
        JOIN LATERAL (
            SELECT value_cents FROM account_values
            WHERE account_id = a.id ORDER BY day DESC LIMIT 1
        ) latest ON true
        WHERE a.user_id = $1 AND a.archived_at IS NULL
        """,
        user.id,
    )
    return FinanceSummary(
        assets_cents=totals["assets"],
        debts_cents=totals["debts"],
        net_worth_cents=totals["assets"] - totals["debts"],
        history=[NetWorthPoint(**dict(row)) for row in history],
        spending=await month_spending(conn, user.id, month),
    )


# Shared expenses -----------------------------------------------------------------------------


class SharedSummary(BaseModel):
    month: str
    #: The whole amounts of the month's shared expenses.
    total_cents: int
    #: One's own shares of them: what counts as spent.
    own_cents: int
    #: What the others still owe of what one paid, unsettled.
    to_collect_cents: int
    #: What one still owes of what someone else paid, unsettled.
    to_pay_cents: int
    #: The month's shared expenses, oldest first.
    transactions: list[Transaction]


@router.get("/finance/shared")
async def shared_summary(
    user: CurrentUser, conn: ConnectionDep, month: Month | None = None
) -> SharedSummary:
    """The month's shared expenses: their total, one's own part and what is pending."""
    month = month or f"{await today_for(conn, user.id):%Y-%m}"
    start, end = month_range(month)
    rows = await conn.fetch(
        """
        SELECT id, day, description, amount_cents, kind, category_id, account, account_id,
               source, split_count, paid_by_me, settled, own_amount_cents AS own_cents
        FROM transactions
        WHERE user_id = $1 AND day >= $2 AND day < $3 AND split_count IS NOT NULL
        ORDER BY day, id
        """,
        user.id,
        start,
        end,
    )
    shared = [Transaction(**dict(row)) for row in rows]
    pending = [t for t in shared if not t.settled]
    return SharedSummary(
        month=month,
        total_cents=sum(t.amount_cents for t in shared),
        own_cents=sum(t.own_cents for t in shared),
        to_collect_cents=sum(t.amount_cents - t.own_cents for t in pending if t.paid_by_me),
        to_pay_cents=sum(t.own_cents for t in pending if not t.paid_by_me),
        transactions=shared,
    )
