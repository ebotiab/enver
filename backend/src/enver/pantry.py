"""What cooking takes from the pantry and what shopping puts in it. Pure code, no database.

Rules (`tests/test_pantry.py` pins each one):

- Only the same thing in the same unit is touched (`shopping.item_key`: name and unit, ignoring
  case). No conversion between units is ever guessed.
- An amount is never invented: an ingredient "to taste" takes nothing, and a pantry item without
  an amount ("there is some") is neither reduced nor given one.
- A quantity never goes below zero.
- These rules only compute; the routes apply them only when the person confirms.
"""

from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from .shopping import Need, Stock, item_key, name_key

#: Why an ingredient of a cooked meal is or is not taken from the pantry.
#: `used`: same name and unit with an amount, it is subtracted. `missing`: not in the pantry.
#: `other_unit`: in the pantry, but in another unit. `to_taste`: the recipe gives no amount.
#: `unmeasured`: in the pantry without an amount ("there is some").
UseStatus = Literal["used", "missing", "other_unit", "to_taste", "unmeasured"]


@dataclass
class Use:
    key: str
    name: str
    unit: str
    #: What the cooked meals take; None when no recipe gives an amount.
    quantity: Decimal | None
    #: What the pantry has in the same unit before; None when it has none or no amount.
    in_pantry: Decimal | None
    #: What the pantry would have after; None unless `status` is `used`.
    left: Decimal | None
    status: UseStatus
    recipes: list[str]


def pantry_use(needs: list[Need], stock: list[Stock]) -> list[Use]:
    """What cooking the meals behind `needs` takes from `stock`, one entry per ingredient and unit.

    The ingredients the pantry can give come first, then the rest, each by name.
    """
    # Of two items that share a key ("l" and "L"), the first one given is the one used.
    pantry: dict[str, Stock] = {}
    for item in stock:
        pantry.setdefault(item_key(item.name, item.unit), item)
    names = {name_key(item.name) for item in stock}
    uses: dict[str, Use] = {}
    for need in needs:
        key = item_key(need.name, need.unit)
        use = uses.get(key)
        if use is None:
            use = uses[key] = Use(
                key=key,
                name=need.name.strip(),
                unit=need.unit.strip(),
                quantity=None,
                in_pantry=None,
                left=None,
                status="missing",
                recipes=[],
            )
        if need.quantity is not None:
            use.quantity = (use.quantity or Decimal(0)) + need.quantity
        if need.recipe not in use.recipes:
            use.recipes.append(need.recipe)
    for key, use in uses.items():
        item = pantry.get(key)
        if use.quantity is None:
            # Nothing to take, whatever the pantry has.
            use.status = "to_taste"
            use.in_pantry = None if item is None else item.quantity
        elif item is None:
            use.status = "other_unit" if name_key(use.name) in names else "missing"
        elif item.quantity is None:
            use.status = "unmeasured"
        else:
            use.status = "used"
            use.in_pantry = item.quantity
            use.left = max(item.quantity - use.quantity, Decimal(0))
    return sorted(uses.values(), key=lambda use: (use.status != "used", use.name.lower(), use.unit))


def restocked(current: Decimal | None, bought: Decimal | None) -> Decimal | None:
    """The amount of a pantry item after adding what was bought, in the same unit.

    An item without an amount stays without one: how much there was is not known, so a sum
    would be invented. Buying without an amount leaves an amount as it was.
    """
    if current is None or bought is None:
        return current
    return current + bought
