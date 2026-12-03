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
