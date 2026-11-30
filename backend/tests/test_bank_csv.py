"""The bank CSV reader: pure code, fed with made-up files."""

import datetime as dt

import pytest

from enver.bank_csv import (
    MAX_ROWS,
    CsvError,
    duplicate_key,
    parse,
    parse_amount,
    propose_category,
)

SPANISH = """Tipo;Fecha de inicio;Descripción;Importe;Divisa;Estado
Pago con tarjeta;03/11/2026 10:15:00;Panadería Inventada;-12,50;EUR;COMPLETADO
Transferencia;04/11/2026;Nómina Ejemplo;1.234,56;EUR;COMPLETADO
Reembolso con tarjeta;05/11/2026;Tienda Ficticia;7,00;EUR;COMPLETADO
"""

ENGLISH = """Type,Started Date,Description,Amount,Currency,State
CARD_PAYMENT,2026-11-03 10:15:00,Panadería Inventada,-12.50,EUR,COMPLETED
TRANSFER,2026-11-04,Nómina Ejemplo,"1,234.56",EUR,COMPLETED
CARD_REFUND,2026-11-05,Tienda Ficticia,7.00,EUR,COMPLETED
"""

TABS = (
    "Fecha\tConcepto\tImporte\n03/11/2026\tPanadería Inventada\t-12,50\n"
    "2026-11-04\tNómina Ejemplo\t1234,56\n05/11/2026\tTienda Ficticia\t7\n"
)


def summary(text: str) -> list[tuple[dt.date, str, int, str]]:
    return [(r.day, r.description, r.amount_cents, r.kind) for r in parse(text).rows]


def test_spanish_and_english_files_give_the_same_movements() -> None:
    expected = [
        (dt.date(2026, 11, 3), "Panadería Inventada", 1250, "expense"),
        (dt.date(2026, 11, 4), "Nómina Ejemplo", 123456, "income"),
        (dt.date(2026, 11, 5), "Tienda Ficticia", 700, "refund"),
    ]
    assert summary(SPANISH) == expected
    assert summary(ENGLISH) == expected


def test_tab_separated_with_mixed_dates_and_without_type() -> None:
    assert summary(TABS) == [
        (dt.date(2026, 11, 3), "Panadería Inventada", 1250, "expense"),
        (dt.date(2026, 11, 4), "Nómina Ejemplo", 123456, "income"),
        (dt.date(2026, 11, 5), "Tienda Ficticia", 700, "income"),
    ]


def test_byte_order_mark_quotes_and_blank_lines_are_ignored() -> None:
    text = '﻿date,description,amount\n\n"2026-11-03","Café, con leche",-2.10\n\n'
    (row,) = parse(text).rows
    assert (row.description, row.amount_cents, row.line) == ("Café, con leche", 210, 3)


@pytest.mark.parametrize(
    ("text", "cents"),
    [
        ("-12,50", -1250),
        ("12.5", 1250),
        ("1.234,56", 123456),
        ("1,234.56", 123456),
        ("1 234,56 €", 123456),
        ("€-3.00", -300),
        ("+40", 4000),
        ("1.234.567", 123456700),
        ("0,125", 13),
        ("(5,00)", -500),
    ],
)
def test_amounts_with_comma_or_point(text: str, cents: int) -> None:
    assert parse_amount(text) == cents


@pytest.mark.parametrize("text", ["", "abc", "1,2,3,4.5.6", "--3"])
def test_unreadable_amounts(text: str) -> None:
    with pytest.raises(ValueError, match="not an amount"):
        parse_amount(text)


def test_exchanges_and_top_ups_are_transfers() -> None:
    text = (
        "Type,Date,Description,Amount\nEXCHANGE,2026-11-03,A dólares,-50\n"
        "TOPUP,2026-11-03,Desde otro banco,100\nRecarga,2026-11-03,Desde otro banco,100\n"
    )
    assert [r.kind for r in parse(text).rows] == ["transfer", "transfer", "transfer"]


def test_rows_not_completed_are_skipped_and_counted() -> None:
    text = (
        "Date,Description,Amount,State\n2026-11-03,Hecho,-1,COMPLETED\n"
        "2026-11-03,Pendiente,-1,PENDING\n2026-11-03,Devuelto,-1,REVERTED\n"
        "2026-11-03,Rechazado,-1,Rechazada\n2026-11-03,Cero,0,COMPLETED\n"
    )
    result = parse(text)
    assert [r.description for r in result.rows] == ["Hecho"]
    assert result.skipped == 4


def test_currency_and_category_columns_are_read() -> None:
    text = "Fecha,Concepto,Importe,Moneda,Categoría\n03/11/2026,Hotel,-80,usd,Viajes\n"
    (row,) = parse(text).rows
    assert (row.currency, row.category) == ("USD", "Viajes")


def test_an_empty_description_gets_a_placeholder() -> None:
    (row,) = parse("Date,Description,Amount\n2026-11-03,,-1\n").rows
    assert row.description == "Sin concepto"


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("", "unreadable"),
        ("\x00\x01\x02", "unreadable"),
        ("Fecha;Concepto;Importe\n", "empty"),
        ("Fecha;Concepto\n03/11/2026;Algo\n", "missing_columns"),
        ("Nombre;Apellido\nAda;Ejemplo\n", "missing_columns"),
        ("Fecha;Concepto;Importe\n31/02/2026;Algo;-1\n", "bad_date"),
        ("Fecha;Concepto;Importe\n03/11/2026;Algo;mucho\n", "bad_amount"),
    ],
)
def test_files_that_cannot_be_read_say_why(text: str, code: str) -> None:
    with pytest.raises(CsvError) as raised:
        parse(text)
    assert raised.value.code == code


def test_the_bad_line_and_the_missing_columns_are_named() -> None:
    with pytest.raises(CsvError) as raised:
        parse("Fecha;Concepto;Importe\n03/11/2026;Algo;-1\n99/99/2026;Algo;-1\n")
    assert raised.value.line == 3
    with pytest.raises(CsvError) as raised:
        parse("Fecha;Concepto\n03/11/2026;Algo\n")
    assert raised.value.missing == ["amount"]


def test_more_rows_than_the_limit_are_refused() -> None:
    rows = "".join(f"2026-11-03,Fila {i},-1\n" for i in range(MAX_ROWS + 1))
    with pytest.raises(CsvError) as raised:
        parse("Date,Description,Amount\n" + rows)
    assert raised.value.code == "too_many_rows"
    assert len(parse("Date,Description,Amount\n" + rows.split("\n", 1)[1]).rows) == MAX_ROWS


def test_duplicate_key_ignores_case_and_spacing() -> None:
    day = dt.date(2026, 11, 3)
    assert duplicate_key(day, "  Panadería   inventada ", 1250) == duplicate_key(
        day, "PANADERÍA INVENTADA", 1250
    )
    assert duplicate_key(day, "Panadería", 1250) != duplicate_key(day, "Panadería", 1251)


CATEGORIES = {"Alimentación": 1, "Viajes": 2, "Ocio": 3}


def test_a_category_named_in_the_file_is_matched_by_name() -> None:
    assert propose_category("viajes", "Hotel", CATEGORIES, {}) == 2
    assert propose_category("alimentacion", "Súper", CATEGORIES, {}) == 1


def test_a_description_always_filed_under_one_category_proposes_it() -> None:
    history = {"panaderia inventada": {1}}
    assert propose_category("", "Panadería  Inventada", CATEGORIES, history) == 1


def test_an_unclear_category_is_left_empty() -> None:
    # An unknown name, a description filed under two categories, or nothing to go on.
    assert propose_category("Mascotas", "Pienso", CATEGORIES, {}) is None
    assert propose_category("", "Tienda", CATEGORIES, {"tienda": {1, 3}}) is None
    assert propose_category("", "Nueva tienda", CATEGORIES, {}) is None
    # Never a guess from a word inside the description.
    assert propose_category("", "Viajes Ejemplo SL", CATEGORIES, {}) is None
