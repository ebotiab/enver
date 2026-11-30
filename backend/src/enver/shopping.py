"""The shopping list of a week, computed from the menu and the pantry. Pure code, no database.

Rules (`tests/test_shopping.py` pins each one):

- A line per ingredient and unit: what the planned meals need, servings times the recipe's
  quantity per serving. Portions already prepared add nothing.
- The pantry is subtracted only when the unit is the same: no conversion is ever guessed. A
  pantry item without a quantity means "there is some" and covers the whole line.
- An ingredient without a quantity ("to taste") is listed without an amount.
- Nothing is hidden: a line that the pantry covers is still returned, marked `covered`.
- A thing goes in the section of the supermarket the person filed its name under; a section is
  never guessed. What has none goes last, in "no section".
- Within a section, what is bought goes last; unticked, it goes back to its place.
"""

from collections.abc import Callable, Iterable, Mapping, Sequence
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


def name_key(name: str) -> str:
    """A name as it is remembered: in lower case, with single spaces."""
    return " ".join(name.lower().split())


def item_key(name: str, unit: str) -> str:
    """What identifies a line of the list: the ingredient and its unit, ignoring case."""
    return f"{name_key(name)}|{unit.strip().lower()}"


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


@dataclass(frozen=True)
class Section:
    id: int
    name: str


def group_by_section[T](
    items: Iterable[T],
    name_of: Callable[[T], str],
    sections: Sequence[Section],
    assigned: Mapping[str, int],
) -> list[tuple[Section | None, list[T]]]:
    """The items by section, in the order of `sections` (the route), then those without one.

    `assigned` maps a `name_key` to a section id. A name nobody filed, or filed under a section
    that is not in `sections`, has no section. Sections with nothing are left out; within each,
    the items keep the order given.
    """
    known = {section.id: section for section in sections}
    by_section: dict[int | None, list[T]] = {}
    for item in items:
        section_id = assigned.get(name_key(name_of(item)))
        by_section.setdefault(section_id if section_id in known else None, []).append(item)
    groups: list[tuple[Section | None, list[T]]] = [
        (section, by_section[section.id]) for section in sections if section.id in by_section
    ]
    if None in by_section:
        groups.append((None, by_section[None]))
    return groups


def bought_last[T](items: Iterable[T], is_bought: Callable[[T], bool]) -> list[T]:
    """What is still to buy first, then what is bought; each in the order given (stable)."""
    items = list(items)
    return [item for item in items if not is_bought(item)] + [
        item for item in items if is_bought(item)
    ]
