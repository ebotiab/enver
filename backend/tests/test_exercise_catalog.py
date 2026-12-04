"""The exercise catalog and the routines' exercises linked to it (issue 93, part 1)."""

import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import asyncpg

from enver import exercises
from enver.auth import users
from enver.db.migrate import MIGRATIONS_DIR, migrate
from enver.db.pool import connect

from .conftest import Api, use_tool

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "frontend" / "public"
MAX_PICTURE_BYTES = 25_000_000
#: The exercises the source lacks, written by hand with their original pictures (issue 131).
ADDED = json.loads((ROOT / "frontend" / "scripts" / "exercises-added.json").read_text())
ADDED_PICTURES = ROOT / "frontend" / "scripts" / "exercises-added"
CATALOG_DOC = ROOT / "docs" / "exercise-catalog.md"

BENCH = "Barbell_Bench_Press_-_Medium_Grip"
SQUAT = "Barbell_Squat"


# The catalog's files -------------------------------------------------------------------------


def test_every_exercise_has_a_spanish_name_and_its_pictures() -> None:
    catalog = exercises.catalog()
    # 873 from free-exercise-db and 10 added by hand (issue 131).
    assert len(catalog) == 883
    for exercise in catalog:
        assert exercise.name.strip(), exercise.id
        assert exercise.name_en.strip(), exercise.id
        assert exercise.primary_muscles, exercise.id
        assert len(exercise.images) == 2, exercise.id
        for image in exercise.images:
            assert image == f"/exercises/{exercise.id}/{image.rsplit('/', 1)[1]}", image
            data = (PUBLIC / image.lstrip("/")).read_bytes()
            assert data[:4] == b"RIFF", image
            assert data[8:12] == b"WEBP", image


def test_ids_and_spanish_names_are_unique() -> None:
    catalog = exercises.catalog()
    assert len({e.id for e in catalog}) == len(catalog)
    assert len({e.name for e in catalog}) == len(catalog)


def test_the_pictures_are_only_the_catalogs_and_weigh_at_most_25_mb() -> None:
    files = {f"/{p.relative_to(PUBLIC).as_posix()}" for p in (PUBLIC / "exercises").rglob("*.*")}
    assert files == {image for e in exercises.catalog() for image in e.images}
    total = sum((PUBLIC / f.lstrip("/")).stat().st_size for f in files)
    assert total <= MAX_PICTURE_BYTES


def test_the_added_exercises_are_in_the_catalog_with_their_pictures() -> None:
    by_id = {e.id: e for e in exercises.catalog()}
    added = ADDED["exercises"]
    assert len(added) == 10
    for entry in added:
        exercise = by_id[entry["id"]]
        assert exercise.name_en == entry["name"]
        # Named after their original: a drawing that changes gets a new address, which no
        # phone has in its cache, and the catalog names the picture of the original it has.
        assert exercise.images == [
            f"/exercises/{exercise.id}/{n}-{sha8(ADDED_PICTURES / original)}.webp"
            for n, original in enumerate(entry["images"])
        ]
        for image in exercise.images:
            assert (PUBLIC / image.lstrip("/")).is_file(), image


def sha8(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def test_the_added_drawings_are_the_drawers_and_stand_on_what_they_stand_on(
    tmp_path: Path,
) -> None:
    """`draw.py` checks that every supporting foot touches its floor, step or bench and that no
    limb goes into a prop; what it draws now is what the repository has."""
    drawer = ADDED_PICTURES / "draw.py"
    run = subprocess.run(  # noqa: S603 - the repository's own script
        [sys.executable, str(drawer), str(tmp_path)], capture_output=True, text=True, check=False
    )
    assert run.returncode == 0, run.stderr or run.stdout
    for entry in ADDED["exercises"]:
        for original in entry["images"]:
            drawn = (tmp_path / original).read_text()
            assert drawn == (ADDED_PICTURES / original).read_text(), original


def test_the_added_ids_can_never_be_the_sources() -> None:
    added = {e["id"] for e in ADDED["exercises"]}
    for exercise in exercises.catalog():
        assert exercise.id.startswith("Enver_") == (exercise.id in added), exercise.id


def credits() -> dict[str, list[str]]:
    """The rows of the added pictures' table in the docs, by the picture they are about."""
    rows: dict[str, list[str]] = {}
    for line in CATALOG_DOC.read_text().splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if line.startswith("| `Enver_") and len(cells) == 4:
            rows[cells[0].strip("`")] = cells[1:]
    return rows


def test_every_added_picture_says_where_it_comes_from_its_author_and_licence() -> None:
    rows = credits()
    pictures = [path for e in ADDED["exercises"] for path in e["images"]]
    assert sorted(rows) == sorted(pictures)
    for picture in pictures:
        origin, author, licence = rows[picture]
        # The origin links to the page of the picture itself (a drawing's is its original here).
        assert re.search(r"\]\((https://|\.\./)[^)\s]+\)", origin), picture
        assert author, picture
        assert licence, picture


def test_the_search_ignores_case_and_accents_in_both_languages() -> None:
    assert BENCH in {e.id for e in exercises.search("PRESS banca")}
    assert BENCH in {e.id for e in exercises.search("bench press")}
    assert SQUAT in {e.id for e in exercises.search("sentadilla con barra")}
    by_muscle = exercises.search(muscle="pecho", equipment="mancuernas")
    assert by_muscle
    assert all(e.equipment == "mancuernas" for e in by_muscle)


def test_the_search_ignores_hyphens() -> None:
    for text in ("pull-up", "pull up", "pullup", "PULL-UPS"):
        assert exercises.search(text)[0].id == "Pullups", text


def ids(found: list[exercises.CatalogExercise], first: int) -> list[str]:
    return [e.id for e in found[:first]]


def test_the_search_puts_the_obvious_exercise_first() -> None:
    # A name that starts with the text, and the plainer of those, comes before one that only
    # contains it ("Jerk en sentadilla").
    squats = exercises.search("sentadilla")
    assert SQUAT in ids(squats, 5)
    assert all(exercises.plain(e.name).startswith("sentadilla") for e in squats[:10])
    assert exercises.search("press de banca")[0].id == BENCH
    assert exercises.search("dominadas")[0].id == "Pullups"


SEARCH_CASES = Path(__file__).with_name("exercise_search.json")


def test_the_search_shows_the_common_exercise_first_as_the_visor_does() -> None:
    """The same cases as the visor's test (frontend/src/features/training/catalog.test.ts)."""
    cases = json.loads(SEARCH_CASES.read_text())["cases"]
    assert len(cases) >= 15
    for case in cases:
        found = exercises.search(case["text"], case.get("muscle"), case.get("equipment"))
        assert ids(found, len(case["first"])) == case["first"], case


def test_singular_and_plural_find_the_same() -> None:
    for one, many in [
        ("abdominal", "abdominales"),
        ("mancuerna", "mancuernas"),
        ("talón", "talones"),
        ("pared", "paredes"),
        ("hombro", "hombros"),
    ]:
        assert ids(exercises.search(one), 99) == ids(exercises.search(many), 99)
    # A muscle shows its basic exercises first, whether or not the name says the word.
    abs_ = exercises.search("abdominales")[:3]
    assert all(e.common_rank is not None and "abdominales" in e.primary_muscles for e in abs_)


def test_a_word_that_is_no_plural_is_not_cut() -> None:
    """ "pies" is not "pie" (which "pierna" holds); "triceps" and "press" are not plurals."""
    named = lambda e: exercises.plain(f"{e.name} {e.name_en}")  # noqa: E731
    assert all("pies" in named(e) for e in exercises.search("pies"))
    assert all("press" in named(e) for e in exercises.search("press"))
    assert all(
        "triceps" in named(e) or "tríceps" in e.primary_muscles for e in exercises.search("triceps")
    )


def test_the_common_exercises_are_ranked_once_each_from_one() -> None:
    ranked = sorted(e.common_rank for e in exercises.catalog() if e.common_rank is not None)
    assert ranked == list(range(1, len(ranked) + 1))
    assert 60 <= len(ranked) <= 90
    listed = json.loads((PUBLIC.parent / "scripts" / "exercises-common.json").read_text())
    by_rank = {e.common_rank: e.id for e in exercises.catalog() if e.common_rank}
    assert [by_rank[rank] for rank in ranked] == listed


def test_a_search_by_muscle_puts_strength_before_stretching() -> None:
    glutes = exercises.search(muscle="glúteos")
    # The common ones first (the hip thrust is "powerlifting" in the source), never a stretch.
    assert glutes[0].id == "Barbell_Hip_Thrust"
    assert all(e.category != "estiramientos" for e in glutes[:10])
    assert all("glúteos" in e.primary_muscles for e in glutes[:10])
    # Within the main muscle, stretches come after everything else.
    main = [e for e in glutes if "glúteos" in e.primary_muscles]
    kinds = [e.category == "estiramientos" for e in main]
    assert kinds == sorted(kinds)


def test_body_weight_includes_what_needs_no_equipment() -> None:
    body = {e.id for e in exercises.search(equipment="peso corporal")}
    no_kit = {e.id for e in exercises.catalog() if e.equipment is None}
    assert len(no_kit) == 77
    assert no_kit <= body
    assert "Pushups" in body
    assert "Barbell_Squat" not in body


# GET /api/exercises --------------------------------------------------------------------------


async def test_the_catalog_is_served_to_whoever_signs_in(api: Api) -> None:
    answer = await api.ada.get("/api/exercises")
    assert answer.status_code == 200
    served = answer.json()
    assert len(served) == len(exercises.catalog())
    bench = next(e for e in served if e["id"] == BENCH)
    assert bench["name"] == "Press de banca"
    assert bench["primary_muscles"] == ["pecho"]
    assert bench["equipment"] == "barra"
    assert bench["images"] == [f"/exercises/{BENCH}/0.webp", f"/exercises/{BENCH}/1.webp"]
    # The same for everyone and changed only by a deploy: the browser keeps it, privately, and
    # asks whether it changed before using it again, so a deploy reaches it at once.
    assert answer.headers["cache-control"] == "private, no-cache"
    tag = answer.headers["etag"]
    again = await api.ada.get("/api/exercises", headers={"If-None-Match": tag})
    assert again.status_code == 304
    assert again.content == b""
    assert again.headers["etag"] == tag
    other = await api.ada.get("/api/exercises", headers={"If-None-Match": '"another"'})
    assert other.status_code == 200
    # A tag weakened on the way (compressing it does) and a list of tags still match.
    for header in (f"W/{tag}", f'"another", {tag}', f'W/"another",W/{tag}', "*"):
        cached = await api.ada.get("/api/exercises", headers={"If-None-Match": header})
        assert cached.status_code == 304, header
    refused = await api.anonymous.get("/api/exercises")
    assert refused.status_code == 401
    assert refused.headers["cache-control"] == "no-store"


# Routines with linked exercises -------------------------------------------------------------


ROUTINE = {
    "name": "Fuerza",
    "exercises": [
        {"name": "Press de banca", "catalog_id": BENCH, "sets": 3, "reps": "8"},
        {"name": "Paseo con mochila", "sets": 1},
    ],
}


async def test_a_routine_keeps_the_catalog_id_of_its_exercises(api: Api) -> None:
    created = await api.ada.post("/api/routines", json=ROUTINE)
    assert created.status_code == 201, created.text
    assert [e["catalog_id"] for e in created.json()["exercises"]] == [BENCH, None]
    [listed] = (await api.ada.get("/api/routines")).json()
    assert [e["catalog_id"] for e in listed["exercises"]] == [BENCH, None]

    # Its name can change: the catalog's is only where it starts.
    renamed = {**listed, "exercises": [{**listed["exercises"][0], "name": "Banca"}]}
    changed = await api.ada.put(f"/api/routines/{listed['id']}", json=renamed)
    assert changed.status_code == 200, changed.text
    [again] = (await api.ada.get("/api/routines")).json()
    assert [(e["name"], e["catalog_id"]) for e in again["exercises"]] == [("Banca", BENCH)]


async def test_an_id_the_catalog_does_not_have_is_refused(api: Api) -> None:
    unknown = {"name": "Fuerza", "exercises": [{"name": "Algo", "catalog_id": "Not_An_Exercise"}]}
    assert (await api.ada.post("/api/routines", json=unknown)).status_code == 422
    created = (await api.ada.post("/api/routines", json={"name": "Fuerza"})).json()
    changed = await api.ada.put(f"/api/routines/{created['id']}", json=unknown)
    assert changed.status_code == 422
    assert (await api.ada.get("/api/routines")).json()[0]["exercises"] == []


async def test_a_routine_without_links_stays_as_it_was(api: Api) -> None:
    plain = {"name": "Carrera", "exercises": [{"name": "Rodaje", "reps": "30 min"}]}
    created = (await api.ada.post("/api/routines", json=plain)).json()
    [exercise] = created["exercises"]
    assert exercise["catalog_id"] is None
    assert (exercise["name"], exercise["reps"]) == ("Rodaje", "30 min")


async def test_the_backup_carries_the_links_and_an_old_one_still_imports(api: Api) -> None:
    await api.ada.post("/api/routines", json=ROUTINE)
    exported = (await api.ada.get("/api/export")).json()
    assert (await api.bob.post("/api/import?replace=true", json=exported)).status_code == 200
    [copied] = (await api.bob.get("/api/export")).json()["routines"]
    assert [e["catalog_id"] for e in copied["exercises"]] == [BENCH, None]

    old = {**exported["routines"][0]}
    old["exercises"] = [
        {key: value for key, value in e.items() if key != "catalog_id"} for e in old["exercises"]
    ]
    imported = await api.bob.post("/api/import?replace=true", json={"routines": [old]})
    assert imported.status_code == 200, imported.text
    [plain] = (await api.bob.get("/api/routines")).json()
    assert [(e["name"], e["catalog_id"]) for e in plain["exercises"]] == [
        ("Press de banca", None),
        ("Paseo con mochila", None),
    ]


async def test_a_link_the_catalog_no_longer_has_never_breaks_a_routine(
    api: Api, db_url: str
) -> None:
    created = (await api.ada.post("/api/routines", json=ROUTINE)).json()
    async with connect(db_url) as conn:
        await conn.execute(
            "UPDATE routine_exercises SET catalog_id = 'Gone_Exercise' "
            "WHERE routine_id = $1 AND catalog_id IS NOT NULL",
            created["id"],
        )
    listed = await api.ada.get("/api/routines")
    assert listed.status_code == 200
    assert [e["catalog_id"] for e in listed.json()[0]["exercises"]] == ["Gone_Exercise", None]
    exported = await api.ada.get("/api/export")
    assert exported.status_code == 200

    imported = await api.bob.post("/api/import?replace=true", json=exported.json())
    assert imported.status_code == 200, imported.text
    [copied] = (await api.bob.get("/api/routines")).json()
    assert [(e["name"], e["catalog_id"]) for e in copied["exercises"]] == [
        ("Press de banca", None),
        ("Paseo con mochila", None),
    ]


# The MCP tool --------------------------------------------------------------------------------


async def test_the_mcp_tool_finds_an_exercise_by_spanish_name_and_by_muscle(api: Api) -> None:
    by_name = await use_tool(api.ada, "search_exercises", {"text": "press de banca"})
    assert BENCH in {e["id"] for e in by_name["exercises"]}

    by_muscle = await use_tool(api.ada, "search_exercises", {"muscle": "cuádriceps"})
    assert len(by_muscle["exercises"]) == 20
    assert by_muscle["more"] == len(exercises.search(muscle="cuádriceps")) - 20
    assert all(
        "cuádriceps" in e["primary_muscles"] + e["secondary_muscles"]
        for e in by_muscle["exercises"]
    )

    both = await use_tool(
        api.ada, "search_exercises", {"text": "sentadilla", "muscle": "cuádriceps"}
    )
    assert both["exercises"]
    assert all(
        exercises.plain("sentadilla") in exercises.plain(e["name"]) for e in both["exercises"]
    )


# The migration -------------------------------------------------------------------------------


async def test_the_migration_of_this_issue_leaves_every_exercise_unlinked(
    db_conn: asyncpg.Connection, tmp_path: Path
) -> None:
    """Exercises written before 0025 keep everything, without a link."""
    later = "0025_exercise_catalog"
    for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if migration.stem != later:
            shutil.copy(migration, tmp_path)
    await migrate(db_conn, tmp_path)
    user = await users.create_user(db_conn, "ada@example.com", "correct horse battery staple")
    routine = await db_conn.fetchval(
        "INSERT INTO routines (user_id, name) VALUES ($1, 'Antes') RETURNING id", user.id
    )
    await db_conn.execute(
        "INSERT INTO routine_exercises (routine_id, position, name, sets, reps) "
        "VALUES ($1, 0, 'Sentadilla', 3, '10')",
        routine,
    )

    shutil.copy(MIGRATIONS_DIR / f"{later}.sql", tmp_path)
    assert await migrate(db_conn, tmp_path) == [later]

    row = await db_conn.fetchrow(
        "SELECT name, sets, reps, catalog_id FROM routine_exercises WHERE routine_id = $1",
        routine,
    )
    assert row is not None
    assert tuple(row) == ("Sentadilla", 3, "10", None)
