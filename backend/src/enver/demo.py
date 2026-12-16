"""Made-up data to try the app: `enver data demo --email …`.

Everything here is invented and dated around today, so the home screen, the week's menu and the
charts have something to show. It is a `Backup` like any other: the import code is the same one
a real backup uses.
"""

import datetime as dt
import random
from typing import Any

from .api.backup import Backup
from .api.common import monday_of
from .defaults import DEFAULT_INCOME_CATEGORIES, DEFAULT_SHOPPING_SECTIONS


def _recipes() -> list[dict[str, Any]]:
    def recipe(
        ref: int,
        name: str,
        meal_types: list[str],
        minutes: int,
        ingredients: list[tuple[str, float | None, str]],
        steps: str,
        emoji: str = "",
    ) -> dict[str, Any]:
        return {
            "id": ref,
            "name": name,
            # Saved for some; for the rest the visor picks one from the name.
            "emoji": emoji,
            "meal_types": meal_types,
            "minutes": minutes,
            "steps": steps,
            "ingredients": [{"name": n, "quantity": q, "unit": u} for n, q, u in ingredients],
        }

    return [
        recipe(
            1,
            "Avena con plátano y nueces",
            ["breakfast"],
            5,
            [
                ("Copos de avena", 60, "g"),
                ("Leche", 250, "ml"),
                ("Plátano", 1, "ud"),
                ("Nueces", 20, "g"),
            ],
            "Calienta la leche con la avena 3 minutos.\nAñade el plátano en rodajas y las nueces.",
        ),
        recipe(
            2,
            "Tostadas con tomate y huevo",
            ["breakfast"],
            10,
            [
                ("Pan integral", 2, "rebanadas"),
                ("Tomate", 1, "ud"),
                ("Huevo", 2, "ud"),
                ("Aceite de oliva", None, ""),
            ],
            "Tuesta el pan y ralla el tomate encima.\nHaz los huevos a la plancha y sírvelos sobre el pan.",
        ),
        recipe(
            3,
            "Lentejas con verduras",
            ["lunch"],
            45,
            [
                ("Lentejas", 90, "g"),
                ("Zanahoria", 1, "ud"),
                ("Cebolla", 0.5, "ud"),
                ("Patata", 1, "ud"),
                ("Pimentón", None, ""),
            ],
            "Sofríe la cebolla y la zanahoria picadas.\nAñade las lentejas, la patata y agua hasta cubrir.\nCuece 35 minutos a fuego medio.",
        )
        | {
            "stretch": [
                {"name": "Arroz integral", "quantity": 40, "unit": "g"},
                {"name": "Huevo", "quantity": 1, "unit": "ud"},
                {"name": "Pan integral", "quantity": 1, "unit": "rebanadas"},
            ],
            "notes": "Están mejor de un día para otro. Aguantan tres días en la nevera.",
        },
        recipe(
            4,
            "Garbanzos con espinacas",
            ["lunch"],
            20,
            [
                ("Garbanzos cocidos", 200, "g"),
                ("Espinacas", 150, "g"),
                ("Ajo", 1, "diente"),
                ("Tomate triturado", 100, "g"),
            ],
            "Dora el ajo, añade el tomate y deja reducir.\nIncorpora los garbanzos y las espinacas 5 minutos.",
        ),
        recipe(
            5,
            "Arroz con pollo y brócoli",
            ["lunch", "dinner"],
            30,
            [("Arroz integral", 80, "g"), ("Pechuga de pollo", 150, "g"), ("Brócoli", 150, "g")],
            "Cuece el arroz.\nSaltea el pollo en dados y añade el brócoli al vapor.",
        ),
        recipe(
            6,
            "Tortilla de calabacín",
            ["dinner"],
            20,
            [("Huevo", 3, "ud"), ("Calabacín", 1, "ud"), ("Cebolla", 0.5, "ud")],
            "Pocha el calabacín y la cebolla.\nMezcla con el huevo batido y cuaja por ambos lados.",
        ),
        recipe(
            7,
            "Salmón al horno con patata",
            ["dinner"],
            35,
            [("Salmón", 180, "g"), ("Patata", 1, "ud"), ("Limón", 0.5, "ud")],
            "Hornea la patata en rodajas 20 minutos a 200 °C.\nAñade el salmón con limón y hornea 12 minutos más.",
            emoji="🐟",
        ),
        recipe(
            8,
            "Yogur con fruta",
            ["snack"],
            2,
            [("Yogur natural", 1, "ud"), ("Fruta de temporada", 1, "ud")],
            "Trocea la fruta y mézclala con el yogur.",
            emoji="🍓",
        ),
    ]


def demo_backup(today: dt.date | None = None) -> Backup:
    today = today or dt.datetime.now(dt.UTC).date()
    week = monday_of(today)
    month_start = today.replace(day=1)
    last_month = (month_start - dt.timedelta(days=1)).replace(day=1)
    # Fixed seed: the same demo every time. Not for security.
    rng = random.Random(7)  # noqa: S311

    def day(offset: int) -> dt.date:
        return today + dt.timedelta(days=offset)

    tasks = [
        {"title": "Renovar el abono de transporte", "due_on": day(0)},
        {"title": "Pedir cita con el dentista", "due_on": day(-2)},
        {"title": "Enviar la factura de noviembre", "due_on": day(1)},
        {
            "title": "Comprar regalo para Marta",
            "due_on": day(4),
            "notes": "Le gustan las novelas gráficas.",
        },
        {"title": "Revisar el seguro del piso", "due_on": day(9)},
        {"title": "Pagar el alquiler", "due_on": day(3), "repeat": "monthly"},
        {"title": "Regar las plantas", "due_on": day(1), "repeat": "weekly"},
        {"title": "Ordenar las fotos del verano"},
        {
            "title": "Llevar la bici a revisión",
            "due_on": day(-6),
            "done_at": dt.datetime.now(dt.UTC) - dt.timedelta(days=5),
        },
    ]
    events = [
        {
            "title": "Comida con el equipo",
            "starts_on": day(0),
            "start_time": "14:00",
            "end_time": "15:30",
            "location": "La Bodeguita",
        },
        {
            "title": "Fisio",
            "starts_on": day(1),
            "start_time": "18:30",
            "end_time": "19:15",
            "location": "Clínica Norte",
            "repeat": "weekly",
            "repeat_until": day(36),
        },
        {"title": "Cena con Marta y Luis", "starts_on": day(3), "start_time": "21:00"},
        {
            "title": "Escapada a la sierra",
            "starts_on": week + dt.timedelta(days=12),
            "ends_on": week + dt.timedelta(days=13),
            "notes": "Llevar botas y chubasquero.",
        },
        {"title": "Cumpleaños de papá", "starts_on": day(16)},
    ]
    # Every day, except stretching on weekdays only; reading has a run of the last days, and an
    # archived habit keeps its old history.
    habit_plans = [
        ("Leer 20 minutos", [1, 2, 3, 4, 5, 6, 7]),
        ("Estirar al levantarse", [1, 2, 3, 4, 5]),
        ("2 litros de agua", [1, 2, 3, 4, 5, 6, 7]),
        ("Sin pantallas tras las 23:00", [1, 2, 3, 4, 5, 6, 7]),
    ]
    habits: list[dict[str, Any]] = []
    for position, (name, weekdays) in enumerate(habit_plans):
        ticked = {day(-n) for n in range(1, 22) if rng.random() < 0.72}
        if position == 0:
            ticked |= {day(-n) for n in range(1, 7)}
        habits.append(
            {
                "name": name,
                "position": position,
                "weekdays": weekdays,
                "checks": sorted(d for d in ticked if d.isoweekday() in weekdays),
            }
        )
    habits.append(
        {
            "name": "Meditar 10 minutos",
            "position": len(habits),
            "archived": True,
            "checks": [day(-n) for n in range(59, 39, -1)],
        }
    )

    routines = [
        {
            "id": 1,
            "name": "Fuerza de tren superior",
            "weekdays": [1, 4],
            "target_minutes": 45,
            "position": 0,
            "notes": "Calentamiento de 5 minutos con gomas antes de empezar.",
            "exercises": [
                {
                    "name": "Press de banca con mancuernas",
                    "catalog_id": "Dumbbell_Bench_Press",
                    "sets": 4,
                    "reps": "8-10",
                    "load": "18 kg",
                    "rest_seconds": 90,
                },
                {
                    "name": "Remo en polea baja",
                    "catalog_id": "Seated_Cable_Rows",
                    "sets": 4,
                    "reps": "10",
                    "load": "45 kg",
                    "rest_seconds": 90,
                },
                {
                    "name": "Press militar",
                    "sets": 3,
                    "reps": "8-10",
                    "load": "12 kg",
                    "rest_seconds": 90,
                },
                {
                    "name": "Jalón al pecho",
                    "catalog_id": "Wide-Grip_Lat_Pulldown",
                    "sets": 3,
                    "reps": "10-12",
                    "load": "40 kg",
                    "rest_seconds": 75,
                },
                {
                    "name": "Elevaciones laterales",
                    "catalog_id": "Side_Lateral_Raise",
                    "sets": 3,
                    "reps": "12-15",
                    "load": "6 kg",
                    "rest_seconds": 60,
                },
                {"name": "Plancha", "sets": 3, "reps": "40 s", "rest_seconds": 45},
            ],
        },
        {
            "id": 2,
            "name": "Fuerza de pierna",
            "weekdays": [2, 5],
            "target_minutes": 45,
            "position": 1,
            "paused": True,
            "pause_note": "En pausa hasta la revisión con el fisio.",
            "exercises": [
                {
                    "name": "Sentadilla goblet",
                    "catalog_id": "Goblet_Squat",
                    "sets": 4,
                    "reps": "10",
                    "load": "16 kg",
                    "rest_seconds": 90,
                },
                {
                    "name": "Peso muerto rumano",
                    "catalog_id": "Romanian_Deadlift",
                    "sets": 3,
                    "reps": "10",
                    "load": "40 kg",
                    "rest_seconds": 90,
                },
                {
                    "name": "Zancadas",
                    "catalog_id": "Dumbbell_Lunges",
                    "sets": 3,
                    "reps": "10 por pierna",
                    "rest_seconds": 75,
                },
            ],
        },
        {
            "id": 3,
            "name": "Movilidad y rodilla",
            "weekdays": [1, 2, 3, 4, 5, 6, 7],
            "target_minutes": 15,
            "position": 2,
            "notes": "Pauta diaria del fisio. Sin dolor: si molesta, se para.",
            "exercises": [
                {"name": "Puente de glúteo", "sets": 3, "reps": "12", "rest_seconds": 45},
                {"name": "Isométrico en pared", "sets": 3, "reps": "30 s", "rest_seconds": 45},
                {"name": "Sentadilla a cajón", "sets": 3, "reps": "10", "rest_seconds": 60},
            ],
        },
    ]
    workouts = []
    for offset in range(1, 29):
        date = day(-offset)
        weekday = date.isoweekday()
        if weekday in (1, 4):
            # The loads go up a little over the four weeks, as a made-up progression.
            press = 16 + 2 * (offset < 14) + 2 * (offset < 4)
            row = 40 + 2.5 * ((28 - offset) // 9)
            workouts.append(
                {
                    "routine_id": 1,
                    "day": date,
                    "title": "Fuerza de tren superior",
                    "minutes": rng.randint(40, 52),
                    "effort": rng.randint(6, 9),
                    "sets": [
                        *(
                            {
                                "exercise": "Press de banca con mancuernas",
                                "reps": reps,
                                "load_kg": press,
                            }
                            for reps in (10, 9, 8, 8)
                        ),
                        *({"exercise": "Remo en polea baja", "reps": 10, "load_kg": row},) * 4,
                        *({"exercise": "Plancha", "reps": None, "load_kg": None},) * 3,
                    ],
                }
            )
        if rng.random() < 0.8:
            workouts.append(
                {
                    "routine_id": 3,
                    "day": date,
                    "title": "Movilidad y rodilla",
                    "minutes": 15,
                    "effort": 3,
                    "pain": rng.randint(0, 2),
                }
            )
        if weekday == 6 and rng.random() < 0.7:
            workouts.append(
                {"day": date, "title": "Paseo largo", "minutes": rng.randint(60, 95), "effort": 4}
            )

    measurements = [
        {
            "day": day(-7 * n),
            "weight_kg": round(74.6 - (12 - n) * 0.13 + rng.uniform(-0.3, 0.3), 1),
            "waist_cm": round(86.5 - (12 - n) * 0.1, 1) if n % 4 == 0 else None,
        }
        for n in range(12, -1, -1)
    ]

    plan = [
        # (weekday offset, slot, recipe id or None, title)
        (0, "breakfast", 1, ""),
        (0, "lunch", 3, ""),
        (0, "dinner", 6, ""),
        (1, "breakfast", 2, ""),
        (1, "lunch", 3, ""),
        (1, "dinner", 7, ""),
        (2, "breakfast", 1, ""),
        (2, "lunch", 4, ""),
        (2, "snack", 8, ""),
        (2, "dinner", 5, ""),
        (3, "breakfast", 2, ""),
        (3, "lunch", 5, ""),
        (3, "dinner", None, "Cena fuera"),
        (4, "breakfast", 1, ""),
        (4, "lunch", 4, ""),
        (4, "dinner", 6, ""),
    ]
    meals = [
        {
            "day": week + dt.timedelta(days=offset),
            "slot": slot,
            "recipe_id": recipe_id,
            "title": title,
            # The second serving of a batch-cooked dish is already made.
            "prepared": recipe_id == 3 and offset == 1,
        }
        for offset, slot, recipe_id, title in plan
    ]
    # Two weeks to alternate: the first is this week's menu as planned.
    menu_templates = [
        {
            "name": "Semana A",
            "meals": [
                {"weekday": offset, "slot": slot, "recipe_id": recipe_id, "title": title}
                for offset, slot, recipe_id, title in plan
            ],
        },
        {
            "name": "Semana B",
            "meals": [
                {"weekday": 0, "slot": "lunch", "recipe_id": 4},
                {"weekday": 1, "slot": "lunch", "recipe_id": 5},
                {"weekday": 2, "slot": "lunch", "recipe_id": 3},
                {"weekday": 3, "slot": "lunch", "recipe_id": 3},
                {"weekday": 4, "slot": "dinner", "title": "Pizza casera"},
            ],
        },
    ]
    pantry = [
        {"name": "Copos de avena", "quantity": 500, "unit": "g"},
        {"name": "Lentejas", "quantity": 400, "unit": "g"},
        {"name": "Arroz integral", "quantity": 100, "unit": "g"},
        {"name": "Huevo", "quantity": 6, "unit": "ud"},
        {"name": "Aceite de oliva", "note": "Botella empezada"},
        {"name": "Pimentón"},
        {"name": "Nueces", "quantity": 30, "unit": "g"},
    ]
    shopping_extras = [
        {"week_start": week, "name": "Papel de cocina"},
        {"week_start": week, "name": "Café", "checked": True},
    ]
    # The default sections, and where most things go; a few are left without one on purpose.
    shopping_sections = [
        {"id": number, "name": name, "position": number - 1}
        for number, name in enumerate(DEFAULT_SHOPPING_SECTIONS, start=1)
    ]
    filed = {
        1: (
            "Ajo, Brócoli, Calabacín, Cebolla, Espinacas, Fruta de temporada, Limón, Patata,"
            " Plátano, Tomate, Zanahoria"
        ),
        2: "Pechuga de pollo, Salmón",
        3: "Huevo, Leche, Yogur natural",
        4: "Pan integral",
        5: "Aceite de oliva, Arroz integral, Copos de avena, Garbanzos cocidos, Lentejas, Nueces",
        8: "Papel de cocina",
    }
    shopping_assignments = [
        {"name": name.strip().lower(), "section_id": section}
        for section, names in filed.items()
        for name in names.split(",")
    ]

    def monthly(start_cents: int, step: int, noise: int) -> list[dict[str, Any]]:
        values = []
        for n in range(8, -1, -1):
            date = today - dt.timedelta(days=30 * n)
            values.append(
                {
                    "day": date,
                    "value_cents": start_cents + (8 - n) * step + rng.randint(-noise, noise),
                }
            )
        return values

    accounts = [
        {
            # Last month's movements below came from this account's file.
            "id": 1,
            "name": "Cuenta corriente",
            "institution": "Banco Ejemplo",
            "kind": "cash",
            "values": monthly(310_000, 4_000, 60_000),
        },
        {
            # The emergency fund below points to this account by its id in the document.
            "id": 2,
            "name": "Cuenta de ahorro",
            "institution": "Banco Ejemplo",
            "kind": "cash",
            "values": monthly(900_000, 25_000, 0),
        },
        {
            # What was put into these two is in the investment movements below, by these ids.
            "id": 3,
            "name": "Fondo indexado global",
            "institution": "Bróker Ejemplo",
            "kind": "investment",
            "values": monthly(1_450_000, 62_000, 45_000),
        },
        {
            "id": 4,
            "name": "Plan de pensiones",
            "institution": "Gestora Ejemplo",
            "kind": "pension",
            "values": monthly(520_000, 9_000, 8_000),
        },
        {
            "name": "Préstamo del coche",
            "institution": "Banco Ejemplo",
            "kind": "debt",
            "values": monthly(640_000, -21_000, 0),
        },
    ]
    budgets = {
        "Vivienda": 85_000,
        "Alimentación": 32_000,
        "Transporte": 9_000,
        "Ocio": 15_000,
        "Salud": 6_000,
        "Suscripciones": 4_500,
        "Compras": 10_000,
        "Otros": 5_000,
    }
    categories = [
        {"id": ref, "name": name, "monthly_budget_cents": cents, "position": ref}
        for ref, (name, cents) in enumerate(budgets.items(), start=1)
    ]
    categories += [
        {"id": len(budgets) + 1 + position, "name": name, "position": position, "kind": "income"}
        for position, name in enumerate(DEFAULT_INCOME_CATEGORIES)
    ]
    category_ref = {category["name"]: category["id"] for category in categories}

    def movements(start: dt.date, until: dt.date) -> list[dict[str, Any]]:
        days = (until - start).days
        rows: list[dict[str, Any]] = [
            {
                "day": start,
                "description": "Nómina",
                "amount_cents": 235_000,
                "kind": "income",
                "category_id": category_ref["Nómina"],
            },
            {
                "day": start,
                "description": "Intereses de la cuenta de ahorro",
                "amount_cents": 1_840,
                "kind": "income",
                "category_id": category_ref["Intereses"],
            },
            {
                "day": start,
                "description": "Alquiler",
                "amount_cents": 85_000,
                "category_id": category_ref["Vivienda"],
            },
            {
                "day": start + dt.timedelta(days=min(4, days)),
                "description": "Aportación al fondo indexado",
                "amount_cents": 30_000,
                "kind": "investment",
                "account_id": 3,
            },
            {
                "day": start + dt.timedelta(days=min(2, days)),
                "description": "Música en streaming",
                "amount_cents": 1_099,
                "category_id": category_ref["Suscripciones"],
            },
            {
                "day": start + dt.timedelta(days=min(6, days)),
                "description": "Abono de transporte",
                "amount_cents": 3_270,
                "category_id": category_ref["Transporte"],
            },
        ]
        extras = [
            ("Supermercado", "Alimentación", 3_500, 7_800),
            ("Frutería", "Alimentación", 800, 2_100),
            ("Cena con amigos", "Ocio", 1_800, 4_200),
            ("Cine", "Ocio", 850, 1_100),
            ("Farmacia", "Salud", 600, 2_400),
            ("Ferretería", "Compras", 700, 3_500),
            ("Café", "Otros", 180, 420),
        ]
        for offset in range(days + 1):
            for description, category, low, high in extras:
                chance = 0.13 if category == "Alimentación" else 0.08
                if rng.random() < chance:
                    rows.append(
                        {
                            "day": start + dt.timedelta(days=offset),
                            "description": description,
                            "amount_cents": rng.randint(low, high),
                            "category_id": category_ref[category],
                        }
                    )
        return rows

    # Last month was imported from the bank's file; this month is written down by hand.
    imported = [
        {"account_id": 1, **movement, "source": "csv"}
        for movement in movements(last_month, month_start - dt.timedelta(days=1))
    ]
    transactions = imported + movements(month_start, today)
    # What the fund and the pension plan started with, the day of their first value.
    opened = today - dt.timedelta(days=240)
    transactions += [
        {
            "day": opened,
            "description": "Aportación inicial al fondo indexado",
            "amount_cents": 1_400_000,
            "kind": "investment",
            "account_id": 3,
        },
        {
            "day": opened,
            "description": "Aportación inicial al plan de pensiones",
            "amount_cents": 500_000,
            "kind": "investment",
            "account_id": 4,
        },
    ]
    transactions.append(
        {
            "day": today,
            "description": "Devolución de la ferretería",
            "amount_cents": 1_250,
            "kind": "refund",
            "category_id": category_ref["Compras"],
        }
    )

    # Fixed expenses and subscriptions: planned in the months they fall in, never spent by
    # themselves (the movements above are what was spent).
    year_start = f"{today.year - 1}-01"
    fixed_expenses = [
        {
            "name": "Alquiler",
            "amount_cents": 85_000,
            "category_id": category_ref["Vivienda"],
            "start_month": year_start,
        },
        {
            "name": "Música en streaming",
            "amount_cents": 1_099,
            "category_id": category_ref["Suscripciones"],
            "start_month": year_start,
        },
        {
            "name": "Abono de transporte",
            "amount_cents": 3_270,
            "category_id": category_ref["Transporte"],
            "start_month": year_start,
        },
        {
            "name": "Seguro del coche",
            "amount_cents": 38_000,
            "category_id": category_ref["Transporte"],
            "frequency": "yearly",
            "start_month": f"{today.year - 1}-{today.month:02}",
        },
        {
            "name": "Revista digital",
            "amount_cents": 4_900,
            "category_id": category_ref["Suscripciones"],
            "frequency": "yearly",
            "start_month": f"{today.year - 1}-03",
            "end_month": f"{today.year + 1}-03",
        },
    ]

    return Backup.model_validate(
        {
            "profile": {
                "display_name": "Alex",
                "timezone": "Europe/Madrid",
                "height_cm": 172,
                "target_weight_kg": 72,
                "birth_year": 1990,
                "sex": "male",
                "activity_level": "moderate",
                "portion_factor": 1.2,
                "assistant_notes": (
                    "Cocino para dos, de lunes a viernes. A mediodía, platos de cuchara."
                    " Sin marisco. Entreno por la tarde."
                ),
                "day_routine": {
                    "wake_up": "07:00",
                    "breakfast": "07:30",
                    "lunch": "14:30",
                    "dinner": "21:15",
                    "bed": "23:30",
                },
            },
            "tasks": tasks,
            "events": events,
            "habits": habits,
            "routines": routines,
            "workouts": workouts,
            "measurements": measurements,
            "guidelines": [
                {
                    "title": "Rodilla: sin saltos ni carrera",
                    "body": "Bici y elíptica sí. Revisar en la próxima cita.",
                    "starts_on": day(-10),
                    "ends_on": day(18),
                    "routine_ids": [2, 3],
                },
                {
                    "title": "Hidratarse en las sesiones largas",
                    "starts_on": day(-40),
                },
                {
                    "title": "Hombro: sin press por encima de la cabeza",
                    "body": "Sustituir por elevaciones laterales ligeras.",
                    "starts_on": day(-60),
                    "ends_on": day(-25),
                    "routine_ids": [1],
                },
            ],
            "recipes": _recipes(),
            "meals": meals,
            "menu_templates": menu_templates,
            "pantry": pantry,
            "shopping_extras": shopping_extras,
            "shopping_sections": shopping_sections,
            "shopping_assignments": shopping_assignments,
            "accounts": accounts,
            "categories": categories,
            "transactions": transactions,
            "fixed_expenses": fixed_expenses,
            "savings_goals": [
                {
                    "name": "Fondo de emergencia",
                    "target_cents": 1_500_000,
                    "target_day": dt.date(today.year + 1, 6, 30),
                    "account_id": 2,
                },
                {
                    "name": "Vacaciones de verano",
                    "target_cents": 200_000,
                    "target_day": dt.date(today.year + 1, 7, 31),
                    "saved_cents": 60_000,
                },
            ],
            "planned_incomes": [
                {"name": "Nómina", "amount_cents": 235_000, "start_month": year_start},
                {
                    "name": "Paga extra de verano",
                    "amount_cents": 120_000,
                    "frequency": "yearly",
                    "start_month": f"{today.year - 1}-06",
                },
                {
                    "name": "Paga extra de Navidad",
                    "amount_cents": 120_000,
                    "frequency": "yearly",
                    "start_month": f"{today.year - 1}-12",
                },
            ],
            "notes": [
                {
                    "slug": "como-trabajo",
                    "title": "Cómo trabajo",
                    "body": (
                        "# Cómo trabajo\n\n"
                        "- Jornada de mañana, de 8:00 a 15:00, en remoto.\n"
                        "- Los martes, reunión de equipo a las 10:00.\n"
                        "- No planificar nada de trabajo en fin de semana.\n"
                    ),
                },
            ],
        }
    )
