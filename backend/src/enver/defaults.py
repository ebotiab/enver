"""What a new account starts with. Nothing here is personal: each person edits it in the app.

The visor is in Spanish, so these names are too.
"""

#: Spending categories created with the profile, in display order.
DEFAULT_CATEGORIES = (
    "Vivienda",
    "Alimentación",
    "Transporte",
    "Ocio",
    "Salud",
    "Suscripciones",
    "Compras",
    "Otros",
)

#: Income categories created with the profile, in display order (and given to the accounts
#: that existed before them by migration 0029, which repeats these names).
DEFAULT_INCOME_CATEGORIES = ("Nómina", "Intereses", "Otros ingresos")

#: Sections of the supermarket, in the order of a usual route; given the first time the shopping
#: list is opened (`api/sections.py`).
DEFAULT_SHOPPING_SECTIONS = (
    "Fruta y verdura",
    "Carne y pescado",
    "Lácteos y huevos",
    "Panadería",
    "Despensa",
    "Congelados",
    "Bebidas",
    "Droguería",
)
