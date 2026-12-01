"""Training guidelines: what someone was told (a physio's advice, a temporary restriction), in view
while planning and training, with the past ones kept as history."""

import datetime as dt

from .conftest import Api


async def today(api: Api) -> dt.date:
    return dt.date.fromisoformat((await api.ada.get("/api/today")).json()["date"])


def guideline(start: dt.date, end: dt.date | None = None, **fields: object) -> dict[str, object]:
    return {
        "title": "Sin impacto",
        "body": "Nada de saltos.",
        "starts_on": f"{start}",
        "ends_on": f"{end}" if end else None,
        **fields,
    }


async def test_a_guideline_is_created_edited_and_deleted(api: Api) -> None:
    day = await today(api)
    knee = (await api.ada.post("/api/routines", json={"name": "Rodilla"})).json()
    body = guideline(day, day + dt.timedelta(days=14), title=" Sin impacto ")
    body["routine_ids"] = [knee["id"]]
    created = await api.ada.post("/api/guidelines", json=body)
    assert created.status_code == 201
    saved = created.json()
    assert saved == {
        "id": saved["id"],
        "title": "Sin impacto",
        "body": "Nada de saltos.",
        "starts_on": f"{day}",
        "ends_on": f"{day + dt.timedelta(days=14)}",
        "routine_ids": [knee["id"]],
        "for_routines": True,
        "state": "current",
    }

    # "Until further notice" is no end date, and it may stop applying to any routine.
    changed = guideline(day, None, title="Caminar sin pendiente", routine_ids=[])
    updated = await api.ada.put(f"/api/guidelines/{saved['id']}", json=changed)
    assert updated.status_code == 200
    assert updated.json()["ends_on"] is None
    assert updated.json()["routine_ids"] == []
    assert updated.json()["for_routines"] is False
    assert updated.json()["state"] == "current"
    listed = (await api.ada.get("/api/guidelines")).json()
    assert [(g["title"], g["routine_ids"]) for g in listed] == [("Caminar sin pendiente", [])]

    assert (await api.ada.delete(f"/api/guidelines/{saved['id']}")).status_code == 204
    assert (await api.ada.get("/api/guidelines")).json() == []
    assert (await api.ada.delete(f"/api/guidelines/{saved['id']}")).status_code == 404
    assert (await api.ada.put(f"/api/guidelines/{saved['id']}", json=changed)).status_code == 404


async def test_its_dates_say_whether_it_applies_today_or_is_history(api: Api) -> None:
    day = await today(api)
    week = dt.timedelta(days=7)
    for title, start, end in (
        ("Pasada", day - 2 * week, day - dt.timedelta(days=1)),
        ("Hasta hoy", day - week, day),
        ("Indefinida", day - week, None),
        ("Futura", day + week, None),
    ):
        body = guideline(start, end, title=title)
        assert (await api.ada.post("/api/guidelines", json=body)).status_code == 201

    listed = (await api.ada.get("/api/guidelines")).json()
    states = {g["title"]: g["state"] for g in listed}
    assert states == {
        "Pasada": "past",
        "Hasta hoy": "current",
        "Indefinida": "current",
        "Futura": "upcoming",
    }
    # In force first, then the upcoming ones, then the history; the last written first on a tie.
    assert [g["title"] for g in listed] == ["Indefinida", "Hasta hoy", "Futura", "Pasada"]


async def test_its_routines_are_kept_apart_from_the_others(api: Api) -> None:
    day = await today(api)
    knee = (await api.ada.post("/api/routines", json={"name": "Rodilla"})).json()
    gym = (await api.ada.post("/api/routines", json={"name": "Gimnasio"})).json()
    body = guideline(day, routine_ids=[knee["id"], knee["id"]])
    created = (await api.ada.post("/api/guidelines", json=body)).json()
    assert created["routine_ids"] == [knee["id"]]
    # It never reaches into the routines: they stay as they were.
    routines = {r["name"]: r for r in (await api.ada.get("/api/routines")).json()}
    assert [r["paused"] for r in routines.values()] == [False, False]
    assert gym["id"] not in (await api.ada.get("/api/guidelines")).json()[0]["routine_ids"]

    assert created["for_routines"] is True

    # Deleting its routine leaves the guideline, without it, and still about routines: a
    # restriction on one routine never becomes one about all training.
    assert (await api.ada.delete(f"/api/routines/{knee['id']}")).status_code == 204
    left = (await api.ada.get("/api/guidelines")).json()[0]
    assert (left["routine_ids"], left["for_routines"]) == ([], True)

    general = (await api.ada.post("/api/guidelines", json=guideline(day, title="Agua"))).json()
    assert general["for_routines"] is False


async def test_a_guideline_cannot_end_before_it_starts_or_point_nowhere(api: Api) -> None:
    day = await today(api)
    backwards = guideline(day, day - dt.timedelta(days=1))
    assert (await api.ada.post("/api/guidelines", json=backwards)).status_code == 422
    assert (
        await api.ada.post("/api/guidelines", json={**guideline(day), "title": " "})
    ).status_code == 422
    nowhere = guideline(day, routine_ids=[987654])
    assert (await api.ada.post("/api/guidelines", json=nowhere)).status_code == 404
    assert (await api.ada.get("/api/guidelines")).json() == []


async def test_guidelines_travel_in_the_backup_with_their_routines(api: Api) -> None:
    day = await today(api)
    document = {
        "routines": [{"id": 7, "name": "Rodilla"}, {"id": 8, "name": "Gimnasio"}],
        "guidelines": [
            guideline(day, routine_ids=[7]),
            # Its routine is not in the document: it arrives about routines, not about all.
            guideline(day, title="Huérfana", routine_ids=[99]),
            guideline(day - dt.timedelta(days=30), day - dt.timedelta(days=10), title="Antigua"),
        ],
    }
    imported = await api.ada.post("/api/import", json=document)
    assert imported.status_code == 200
    assert imported.json()["imported"]["guidelines"] == 3

    routines = {r["name"]: r["id"] for r in (await api.ada.get("/api/routines")).json()}
    listed = {g["title"]: g for g in (await api.ada.get("/api/guidelines")).json()}
    assert listed["Sin impacto"]["routine_ids"] == [routines["Rodilla"]]
    assert listed["Antigua"]["state"] == "past"
    assert (listed["Huérfana"]["routine_ids"], listed["Huérfana"]["for_routines"]) == ([], True)
    assert listed["Antigua"]["for_routines"] is False

    exported = (await api.ada.get("/api/export")).json()
    assert {g["title"] for g in exported["guidelines"]} == {"Sin impacto", "Antigua", "Huérfana"}
    by_id = {r["id"]: r["name"] for r in exported["routines"]}
    exported_knee = next(g for g in exported["guidelines"] if g["title"] == "Sin impacto")
    assert [by_id[i] for i in exported_knee["routine_ids"]] == ["Rodilla"]

    # Exported and imported again, the one whose routine is gone is still about routines.
    copied = await api.bob.post("/api/import", json=exported)
    assert copied.status_code == 200
    orphan = next(
        g for g in (await api.bob.get("/api/guidelines")).json() if g["title"] == "Huérfana"
    )
    assert orphan["for_routines"] is True

    replaced = await api.ada.post("/api/import?replace=true", json={"tasks": []})
    assert replaced.status_code == 200
    assert (await api.ada.get("/api/guidelines")).json() == []
