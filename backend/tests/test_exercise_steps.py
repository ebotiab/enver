"""How each exercise of the catalog is done, in Spanish (issue 93, part 2)."""

import json
import re
from pathlib import Path

from enver import exercises

from .conftest import Api, use_tool

#: The steps as written by hand, which `make exercises` carries into the catalog.
WRITTEN = Path(__file__).resolve().parents[2] / "frontend" / "scripts" / "exercises-steps-es.json"
BENCH = "Barbell_Bench_Press_-_Medium_Grip"

#: Common English words that a step left untranslated would carry. The loanwords the catalog's
#: own names use (press, curl, crunch, kettlebell, fitball, multipower, rack…) are Spanish here.
ENGLISH = re.compile(
    r"\b(the|and|your|with|of|to|hold|keep|slowly|repeat|until|then|while|this|arms?|legs?|"
    r"back|feet|foot|hands?|knees?|hips?|toes|elbows?|shoulders?|chest|floor|body|grip|bench|"
    r"weight|starting|position|squeeze|lower|raise|stretch|straight|up|down|cable|dumbbells?|"
    r"barbell|ball|bands?|machine|seconds?)\b",
    re.IGNORECASE,
)
#: What a step never says: repetitions, breathing and what the exercise is good for.
FILLER = re.compile(r"repite|repetici|respira|inspira|espira|este ejercicio", re.IGNORECASE)


def test_every_exercise_has_two_to_four_short_steps() -> None:
    for exercise in exercises.catalog():
        steps = exercise.steps
        assert 2 <= len(steps) <= 4, exercise.id
        assert len(set(steps)) == len(steps), f"{exercise.id}: a step said twice"
        for step in steps:
            assert step.strip() == step, (exercise.id, step)
            assert step, exercise.id
            assert len(step) <= 110, (exercise.id, len(step), step)
            assert step[0].isupper(), (exercise.id, step)
            assert step.endswith("."), (exercise.id, step)
            assert not step.endswith(".."), (exercise.id, step)
            assert "\n" not in step, exercise.id


def test_the_steps_are_spanish_without_filler() -> None:
    for exercise in exercises.catalog():
        for step in exercise.steps:
            assert not ENGLISH.search(step), (exercise.id, step)
            assert not FILLER.search(step), (exercise.id, step)


#: The word the steps use for each piece of equipment the catalog names (the glossary of
#: docs/exercise-catalog.md). "máquina", "otro" and "peso corporal" name nothing to hold.
EQUIPMENT_WORD = {
    "barra": r"\bbarra",
    "barra Z": r"\bbarra",
    "mancuernas": r"mancuerna",
    "kettlebell": r"kettlebell",
    "polea": r"polea",
    "bandas elásticas": r"\bbanda",
    "fitball": r"fitball",
    "balón medicinal": r"balón",
    "rodillo de espuma": r"rodillo",
}
#: Exercises whose steps rightly never name their catalog equipment.
EQUIPMENT_EXCEPTIONS = {
    # The source says "barra", but both photos show a weight plate, and so do the steps.
    "Car_Drivers",
    "Weighted_Sissy_Squat",
    # A seated chest-press machine whose cables are inside it: the steps say "la máquina".
    "Cable_Chest_Press",
}


def test_the_steps_name_the_equipment_the_catalog_says() -> None:
    """Steps that never name their exercise's equipment usually describe another one (an
    exercise with a bar written as if with dumbbells)."""
    for exercise in exercises.catalog():
        word = EQUIPMENT_WORD.get(exercise.equipment or "")
        if word is None or exercise.id in EQUIPMENT_EXCEPTIONS:
            continue
        assert any(re.search(word, step, re.IGNORECASE) for step in exercise.steps), (
            exercise.id,
            exercise.equipment,
        )


def test_the_catalog_carries_the_steps_as_written() -> None:
    """The catalog is generated: a change to the written steps needs `make exercises`."""
    written = json.loads(WRITTEN.read_text(encoding="utf-8"))
    assert written == {exercise.id: exercise.steps for exercise in exercises.catalog()}


async def test_the_catalog_is_served_with_its_steps(api: Api) -> None:
    served = (await api.ada.get("/api/exercises")).json()
    bench = next(e for e in served if e["id"] == BENCH)
    assert bench["steps"] == next(e.steps for e in exercises.catalog() if e.id == BENCH)


async def test_the_mcp_search_says_how_it_is_done_only_when_asked(api: Api) -> None:
    short = await use_tool(api.ada, "search_exercises", {"text": "press de banca"})
    assert all(e["steps"] is None for e in short["exercises"])

    explained = await use_tool(
        api.ada, "search_exercises", {"text": "press de banca", "steps": True}
    )
    bench = next(e for e in explained["exercises"] if e["id"] == BENCH)
    assert 2 <= len(bench["steps"]) <= 4
    assert all(e["steps"] for e in explained["exercises"])
