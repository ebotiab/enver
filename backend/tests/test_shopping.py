"""The shopping list's rules, without a database."""

from decimal import Decimal

from enver.shopping import (
    Need,
    Section,
    Stock,
    bought_last,
    group_by_section,
    item_key,
    name_key,
    shopping_list,
)


def need(name: str, quantity: str | None, unit: str = "g", recipe: str = "Lentejas") -> Need:
    return Need(name, unit, None if quantity is None else Decimal(quantity), recipe)


def stock(name: str, quantity: str | None, unit: str = "g") -> Stock:
    return Stock(name, unit, None if quantity is None else Decimal(quantity))


def test_meals_that_share_an_ingredient_add_up_in_one_line() -> None:
    [line] = shopping_list([need("Lentejas", "90"), need("lentejas ", "45", recipe="Ensalada")], [])
    assert (line.name, line.needed, line.to_buy) == ("Lentejas", Decimal(135), Decimal(135))
    assert line.recipes == ["Lentejas", "Ensalada"]
    assert not line.covered


def test_the_same_ingredient_in_another_unit_is_another_line() -> None:
    lines = shopping_list([need("Tomate", "2", "ud"), need("Tomate", "100", "g")], [])
    assert {line.key for line in lines} == {item_key("Tomate", "ud"), item_key("Tomate", "g")}


def test_the_pantry_is_subtracted_when_the_unit_matches() -> None:
    [line] = shopping_list([need("Arroz", "160")], [stock("arroz", "100")])
    assert (line.in_pantry, line.to_buy, line.covered) == (Decimal(100), Decimal(60), False)


def test_a_pantry_that_has_enough_covers_the_line_without_hiding_it() -> None:
    [line] = shopping_list([need("Arroz", "80")], [stock("Arroz", "500")])
    assert (line.to_buy, line.covered) == (Decimal(0), True)


def test_another_unit_in_the_pantry_is_never_converted() -> None:
    [line] = shopping_list([need("Leche", "250", "ml")], [stock("Leche", "1", "l")])
    assert (line.in_pantry, line.to_buy, line.covered) == (None, Decimal(250), False)


def test_a_pantry_item_without_quantity_covers_whatever_is_needed() -> None:
    [line] = shopping_list([need("Aceite", "30", "ml")], [stock("Aceite", None, "ml")])
    assert (line.to_buy, line.covered) == (Decimal(0), True)


def test_an_ingredient_without_quantity_is_listed_without_an_amount() -> None:
    [line] = shopping_list([need("Pimentón", None, "")], [])
    assert (line.needed, line.to_buy, line.covered) == (None, None, False)


def test_an_empty_pantry_entry_does_not_cover_an_ingredient_to_taste() -> None:
    [line] = shopping_list([need("Pimentón", None, "")], [stock("Pimentón", "0", "")])
    assert not line.covered


def test_lines_to_buy_come_before_covered_ones() -> None:
    lines = shopping_list(
        [need("Arroz", "80"), need("Zanahoria", "1", "ud")], [stock("Arroz", "500")]
    )
    assert [line.name for line in lines] == ["Zanahoria", "Arroz"]


# Sections of the supermarket -------------------------------------------------------------------

FRUIT = Section(1, "Fruta y verdura")
DAIRY = Section(2, "Lácteos y huevos")


def test_a_name_is_remembered_ignoring_case_and_spaces() -> None:
    assert name_key("  Leche   ENTERA ") == name_key("leche entera") == "leche entera"
    # The same criterion as a line's key, without its unit.
    assert item_key("Leche  entera", "L").startswith(name_key("leche entera") + "|")


def test_lines_are_grouped_in_the_order_of_the_route_with_no_section_last() -> None:
    names = ["Yogur", "Sal", "Manzanas", "Leche", "Peras"]
    assigned = {"yogur": DAIRY.id, "manzanas": FRUIT.id, "leche": DAIRY.id, "peras": FRUIT.id}
    groups = group_by_section(names, lambda name: name, [FRUIT, DAIRY], assigned)
    assert groups == [
        (FRUIT, ["Manzanas", "Peras"]),
        (DAIRY, ["Yogur", "Leche"]),
        (None, ["Sal"]),
    ]


def test_a_section_is_never_guessed_and_empty_sections_are_left_out() -> None:
    groups = group_by_section(["Fresas", "Pan"], lambda name: name, [FRUIT, DAIRY], {})
    assert groups == [(None, ["Fresas", "Pan"])]


def test_an_assignment_to_a_section_that_no_longer_exists_counts_as_none() -> None:
    groups = group_by_section(["Queso"], lambda name: name, [FRUIT], {"queso": 99})
    assert groups == [(None, ["Queso"])]


def test_what_is_bought_goes_last_and_comes_back_to_its_place() -> None:
    items = [("Ajo", False), ("Brócoli", True), ("Cebolla", False), ("Dátiles", True)]
    walked = bought_last(items, lambda item: item[1])
    assert [name for name, _ in walked] == ["Ajo", "Cebolla", "Brócoli", "Dátiles"]
    # Unticked, each one is back where it was.
    unticked = [(name, False) for name, _ in items]
    assert [name for name, _ in bought_last(unticked, lambda item: item[1])] == [
        "Ajo",
        "Brócoli",
        "Cebolla",
        "Dátiles",
    ]
