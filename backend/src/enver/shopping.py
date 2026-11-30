"""The shopping list of a week, computed from the menu and the pantry. Pure code, no database.

Rules (`tests/test_shopping.py` pins each one):

- A line per ingredient and unit: what the planned meals need, servings times the recipe's
  quantity per serving. Portions already prepared add nothing.
- The pantry is subtracted only when the unit is the same: no conversion is ever guessed. A
  pantry item without a quantity means "there is some" and covers the whole line.
- An ingredient without a quantity ("to taste") is listed without an amount.
- Nothing is hidden: a line that the pantry covers is still returned, marked `covered`.
"""

from collections.abc import Iterable
from dataclasses import dataclass, field
from decimal import Decimal


@dataclass(frozen=True)
class Need:
    """One ingredient of one planned meal, already multiplied by its servings."""

    name: str
    unit: str
    quantity: Decimal | None
    recipe: str


@dataclass(frozen=True)
class Stock:
    name: str
    unit: str
    quantity: Decimal | None


@dataclass
class Line:
    key: str
    name: str
    unit: str
    #: Total the menu needs; None when no meal gives an amount.
    needed: Decimal | None
    #: What the pantry has in the same unit; None when it has none or no amount.
    in_pantry: Decimal | None
    #: What is left to buy; None when the line has no amount.
    to_buy: Decimal | None
    #: The pantry has all of it.
    covered: bool
    recipes: list[str] = field(default_factory=list)


def item_key(name: str, unit: str) -> str:
    """What identifies a line of the list: the ingredient and its unit, ignoring case."""
    return f"{' '.join(name.lower().split())}|{unit.strip().lower()}"


def shopping_list(needs: Iterable[Need], stock: Iterable[Stock]) -> list[Line]:
    pantry = {item_key(item.name, item.unit): item for item in stock}
    lines: dict[str, Line] = {}
    for need in needs:
        key = item_key(need.name, need.unit)
        line = lines.get(key)
        if line is None:
            line = lines[key] = Line(
                key=key,
                name=need.name.strip(),
                unit=need.unit.strip(),
                needed=None,
                in_pantry=None,
                to_buy=None,
                covered=False,
            )
        if need.quantity is not None:
            line.needed = (line.needed or Decimal(0)) + need.quantity
        if need.recipe not in line.recipes:
            line.recipes.append(need.recipe)
    for key, line in lines.items():
        item = pantry.get(key)
        if item is None:
            line.to_buy = line.needed
            continue
        line.in_pantry = item.quantity
        if item.quantity is None or line.needed is None:
            # "There is some" at home, or the recipe gives no amount: having it is enough.
            line.covered = item.quantity is None or item.quantity > 0
            line.to_buy = (
                None if line.needed is None else (Decimal(0) if line.covered else line.needed)
            )
        else:
            line.to_buy = max(line.needed - item.quantity, Decimal(0))
            line.covered = line.to_buy == 0
    return sorted(lines.values(), key=lambda line: (line.covered, line.name.lower(), line.unit))
