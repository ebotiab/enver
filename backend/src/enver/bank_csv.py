"""Reading a bank's CSV export into movements. Pure code, no database.

Rules (`tests/test_bank_csv.py` pins each one):

- The separator (`;`, tab or `,`) is the one the header line uses most. A byte order mark,
  quotes and blank lines are handled as a spreadsheet would.
- Columns are found by their header, in Spanish or English: date, description and amount are
  needed; currency, state, type and category are used when present.
- Amounts take a comma or a point as decimal mark, with or without thousands separators. The file
  decides: a value that can only be read one way (`12,50`, `1.234,56`) settles it for the rest.
- Dates are `dd/mm/aaaa` (or with `-` or `.`) or ISO, with or without a time.
- The sign gives the kind (out: expense, in: income) unless the type says better: a refund is a
  refund, and an exchange or a top-up only moves money between your own accounts (transfer).
- Rows that did not happen (pending, reverted, declined…) and zero amounts are skipped and counted.
- A file that cannot be read is refused whole, saying why: nothing half-imported.
- A category is proposed only when it is clear: the file names an existing category, or every
  earlier movement with the same description was filed under the same one. Otherwise none.
"""

import csv
import datetime as dt
import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Literal

#: The most rows one import takes.
MAX_ROWS = 1000
#: The most characters one file may have (well under the platform's request limit).
MAX_CHARS = 2_000_000

Kind = Literal["expense", "income", "refund", "transfer"]
ErrorCode = Literal[
    "unreadable", "empty", "missing_columns", "too_many_rows", "bad_date", "bad_amount"
]

_MAX_DESCRIPTION = 200


def normalize(text: str) -> str:
    """Lowercase, without accents, punctuation or repeated spaces: for comparing names."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    plain = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(re.sub(r"[^\w]+", " ", plain).split())


# Columns, by every header they may have; the first one present wins.
_COLUMNS: dict[str, list[str]] = {
    "date": [
        "fecha",
        "date",
        "fecha de inicio",
        "started date",
        "fecha operacion",
        "fecha de operacion",
        "transaction date",
        "booking date",
        "fecha contable",
        "fecha valor",
        "value date",
        "fecha de finalizacion",
        "completed date",
    ],
    "description": [
        "concepto",
        "descripcion",
        "description",
        "concept",
        "detalle",
        "details",
        "comercio",
        "merchant",
        "beneficiario",
        "payee",
        "memo",
    ],
    "amount": ["importe", "amount", "cantidad", "monto", "importe eur", "amount eur"],
    "currency": ["moneda", "divisa", "currency"],
    "state": ["estado", "state", "status"],
    "type": ["tipo", "type", "tipo de movimiento", "transaction type"],
    "category": ["categoria", "category"],
}
_REQUIRED = ("date", "description", "amount")

_NOT_DONE = {
    "pending",
    "pendiente",
    "reverted",
    "revertido",
    "revertida",
    "declined",
    "rechazado",
    "rechazada",
    "denegado",
    "denegada",
    "failed",
    "fallido",
    "fallida",
    "cancelled",
    "canceled",
    "cancelado",
    "cancelada",
    "anulado",
    "anulada",
}
_REFUND_WORDS = ("refund", "reembolso", "devolucion", "reversal")
_TRANSFER_WORDS = ("exchange", "cambio", "topup", "top up", "recarga")


class CsvError(ValueError):
    """Why a file cannot be imported. `code` is for the visor to word it; the rest is detail."""

    def __init__(
        self,
        code: ErrorCode,
        message: str,
        *,
        line: int | None = None,
        missing: list[str] | None = None,
    ) -> None:
        super().__init__(message)
        self.code: ErrorCode = code
        self.line = line
        self.missing = missing or []


@dataclass(frozen=True)
class Row:
    #: Line of the file it came from (1 is the header), to point at it.
    line: int
    day: dt.date
    description: str
    #: Always positive: `kind` says what it means.
    amount_cents: int
    kind: Kind
    #: As written in the file (upper case), when it has the column.
    currency: str | None
    #: The file's own category, when it has the column; only a hint.
    category: str


@dataclass
class Parsed:
    rows: list[Row] = field(default_factory=list)
    #: Rows that did not happen or move nothing.
    skipped: int = 0


# Amounts --------------------------------------------------------------------------------------

_SEPARATORS = ",."


def _clean_amount(text: str) -> tuple[str, bool]:
    """The digits and separators, and whether the amount is negative."""
    value = re.sub(r"[\s€$£]|[A-Za-z]{3}$|^[A-Za-z]{3}", "", text.strip())
    negative = False
    if value.startswith("(") and value.endswith(")"):
        negative, value = True, value[1:-1]
    if value[:1] in ("+", "-"):
        negative, value = value[0] == "-", value[1:]
    if not re.fullmatch(r"\d[\d.,]*", value) or value[-1] in _SEPARATORS:
        raise ValueError(f"not an amount: {text!r}")
    return value, negative


def decimal_mark(value: str) -> str | None:
    """The decimal mark a value can only have been written with, if it says."""
    positions = [i for i, c in enumerate(value) if c in _SEPARATORS]
    if not positions:
        return None
    last = value[positions[-1]]
    if len({value[i] for i in positions}) == 2:
        return last
    if value.count(last) > 1:  # repeated: thousands, so the other one is the decimal mark
        return "." if last == "," else ","
    decimals = len(value) - positions[-1] - 1
    if decimals != 3 or value[: positions[-1]] in {"0", ""}:
        return last
    return None  # 1,234 or 1.234: either way


def parse_amount(text: str, mark: str | None = None) -> int:
    """Cents (negative for money out). `mark` is the file's decimal mark, when known."""
    value, negative = _clean_amount(text)
    mark = decimal_mark(value) or mark
    if mark is None:  # 1.234 or 1,234 with nothing else to go on: thousands
        mark = "." if "," in value else ","
    thousands = "." if mark == "," else ","
    whole, _, decimals = value.replace(thousands, "").partition(mark)
    if mark in decimals or not whole:
        raise ValueError(f"not an amount: {text!r}")
    try:
        amount = Decimal(f"{whole}.{decimals or 0}")
    except InvalidOperation:
        raise ValueError(f"not an amount: {text!r}") from None
    cents = int((amount * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return -cents if negative else cents


def _file_mark(values: list[str]) -> str | None:
    for text in values:
        try:
            mark = decimal_mark(_clean_amount(text)[0])
        except ValueError:
            continue
        if mark:
            return mark
    return None


# Dates ----------------------------------------------------------------------------------------

_ISO = re.compile(r"(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?")
_DMY = re.compile(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?: .*)?")


def parse_day(text: str) -> dt.date:
    text = text.strip()
    if match := _ISO.fullmatch(text):
        year, month, day = match.groups()
    elif match := _DMY.fullmatch(text):
        day, month, year = match.groups()
    else:
        raise ValueError(f"not a date: {text!r}")
    return dt.date(int(year), int(month), int(day))


# The file -------------------------------------------------------------------------------------


def _delimiter(header: str) -> str:
    counts = {d: header.count(d) for d in (";", "\t", ",")}
    return max(counts, key=lambda d: counts[d])  # ties: the first, ";" before ","


def _columns(header: list[str]) -> dict[str, int]:
    names = {normalize(name): i for i, name in reversed(list(enumerate(header)))}
    found: dict[str, int] = {}
    for column, aliases in _COLUMNS.items():
        for alias in aliases:
            if alias in names:
                found[column] = names[alias]
                break
    return found


def _kind(type_text: str, cents: int) -> Kind:
    kind = normalize(type_text)
    if any(word in kind for word in _REFUND_WORDS):
        return "refund"
    if any(word in kind for word in _TRANSFER_WORDS):
        return "transfer"
    return "expense" if cents < 0 else "income"


def parse(text: str, max_rows: int = MAX_ROWS) -> Parsed:
    """The movements in a bank's CSV export. Raises `CsvError` for a file it cannot import."""
    text = text.removeprefix("﻿")
    if not text.strip() or "\x00" in text or len(text) > MAX_CHARS:
        raise CsvError("unreadable", "The file is empty, binary or too large.")
    lines = [line for line in text.splitlines() if line.strip()]
    try:
        records = list(csv.reader(lines, delimiter=_delimiter(lines[0])))
    except csv.Error as error:
        raise CsvError("unreadable", f"The file is not a CSV: {error}.") from None
    # Line numbers of the file, blank lines included, so a message can point at the right one.
    numbers = [n for n, line in enumerate(text.splitlines(), start=1) if line.strip()]

    columns = _columns(records[0])
    missing = [name for name in _REQUIRED if name not in columns]
    if missing:
        raise CsvError(
            "missing_columns", f"Missing columns: {', '.join(missing)}.", missing=missing
        )
    body = [
        (n, r) for n, r in zip(numbers[1:], records[1:], strict=False) if any(c.strip() for c in r)
    ]
    if not body:
        raise CsvError("empty", "The file has no movements.")
    if len(body) > max_rows:
        raise CsvError("too_many_rows", f"More than {max_rows} rows.")

    def cell(record: list[str], column: str) -> str:
        index = columns.get(column)
        return record[index].strip() if index is not None and index < len(record) else ""

    mark = _file_mark([cell(r, "amount") for _, r in body])
    result = Parsed()
    for line, record in body:
        try:
            day = parse_day(cell(record, "date"))
        except ValueError:
            raise CsvError("bad_date", f"Line {line}: unreadable date.", line=line) from None
        try:
            cents = parse_amount(cell(record, "amount"), mark)
        except ValueError:
            raise CsvError("bad_amount", f"Line {line}: unreadable amount.", line=line) from None
        if cents == 0 or normalize(cell(record, "state")) in _NOT_DONE:
            result.skipped += 1
            continue
        result.rows.append(
            Row(
                line=line,
                day=day,
                description=(cell(record, "description") or "Sin concepto")[:_MAX_DESCRIPTION],
                amount_cents=abs(cents),
                kind=_kind(cell(record, "type"), cents),
                currency=cell(record, "currency").upper() or None,
                category=cell(record, "category"),
            )
        )
    return result


# Against what is already there ----------------------------------------------------------------


def duplicate_key(day: dt.date, description: str, amount_cents: int) -> tuple[dt.date, str, int]:
    """Two movements with the same key are probably the same one."""
    return day, normalize(description), amount_cents


def propose_category(
    file_category: str,
    description: str,
    categories: Mapping[str, int],
    history: Mapping[str, int],
) -> int | None:
    """The category to propose, or None when there is nothing to go on.

    `categories` maps each category's name to its id (the ones that can be proposed); `history`
    maps a normalized description to the category of the movement written down last with it:
    what the person last chose for it, which is what is remembered.
    """
    by_name = {normalize(name): category_id for name, category_id in categories.items()}
    if file_category:
        return by_name.get(normalize(file_category))
    remembered = history.get(normalize(description))
    return remembered if remembered in categories.values() else None
