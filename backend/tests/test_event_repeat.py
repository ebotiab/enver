"""Events that repeat, with occurrences moved or cancelled (issue 15, part 3), on PostgreSQL."""

from typing import Any

from .conftest import Api

PHYSIO = {
    "title": "Fisio",
    "starts_on": "2026-03-23",
    "start_time": "18:30",
    "end_time": "19:15",
    "location": "Clínica Norte",
    "repeat": "weekly",
}


async def make(api: Api, **fields: Any) -> dict[str, Any]:
    created = await api.ada.post("/api/events", json={**PHYSIO, **fields})
    assert created.status_code == 201, created.text
    return created.json()


async def between(api: Api, start: str, end: str) -> list[dict[str, Any]]:
    listed = await api.ada.get(f"/api/events?start={start}&end={end}")
    assert listed.status_code == 200, listed.text
    return listed.json()


def when(events: list[dict[str, Any]]) -> list[tuple[str, str | None]]:
    return [(event["starts_on"], event["start_time"]) for event in events]


async def test_a_repeating_event_shows_every_occurrence_in_the_range(api: Api) -> None:
    series = await make(api)
    assert (series["repeat"], series["occurs_on"]) == ("weekly", None)
    listed = await between(api, "2026-03-24", "2026-04-12")
    assert when(listed) == [("2026-03-30", "18:30:00"), ("2026-04-06", "18:30:00")]
    assert {event["id"] for event in listed} == {series["id"]}
    assert [event["occurs_on"] for event in listed] == ["2026-03-30", "2026-04-06"]
    # The series as it was saved, to edit all of it.
    stored = (await api.ada.get(f"/api/events/{series['id']}")).json()
    assert (stored["starts_on"], stored["occurs_on"]) == ("2026-03-23", None)


async def test_it_keeps_its_local_time_across_both_changes_of_clocks(api: Api) -> None:
    # Spain moves its clocks on 29 March and 25 October 2026.
    await make(api)
    assert when(await between(api, "2026-03-28", "2026-03-31")) == [("2026-03-30", "18:30:00")]
    assert when(await between(api, "2026-10-24", "2026-10-27")) == [("2026-10-26", "18:30:00")]
    await api.ada.put("/api/profile", json={"timezone": "Europe/Madrid"})
    today = (await api.ada.get("/api/today?date=2026-10-26")).json()
    assert [(e["title"], e["start_time"]) for e in today["events"]] == [("Fisio", "18:30:00")]


async def test_monthly_and_yearly_ones_keep_their_day(api: Api) -> None:
    await make(
        api,
        title="Recibo",
        starts_on="2027-01-31",
        start_time=None,
        end_time=None,
        repeat="monthly",
    )
    assert [e["starts_on"] for e in await between(api, "2027-02-01", "2027-03-31")] == [
        "2027-02-28",
        "2027-03-31",
    ]


async def test_it_stops_after_its_last_day(api: Api) -> None:
    await make(api, repeat_until="2026-04-05")
    assert when(await between(api, "2026-03-23", "2026-04-30")) == [
        ("2026-03-23", "18:30:00"),
        ("2026-03-30", "18:30:00"),
    ]
    refused = await api.ada.post("/api/events", json={**PHYSIO, "repeat_until": "2026-03-01"})
    assert refused.status_code == 422
    alone = await api.ada.post(
        "/api/events", json={**PHYSIO, "repeat": None, "repeat_until": "2026-04-05"}
    )
    assert alone.status_code == 422


async def test_one_occurrence_can_be_moved_without_touching_the_others(api: Api) -> None:
    series = await make(api)
    moved = await api.ada.put(
        f"/api/events/{series['id']}/occurrences/2026-03-30",
        json={"starts_on": "2026-04-01", "start_time": "10:00", "end_time": "10:45"},
    )
    assert moved.status_code == 200, moved.text
    assert (moved.json()["starts_on"], moved.json()["occurs_on"]) == ("2026-04-01", "2026-03-30")
    assert when(await between(api, "2026-03-23", "2026-04-08")) == [
        ("2026-03-23", "18:30:00"),
        ("2026-04-01", "10:00:00"),
        ("2026-04-06", "18:30:00"),
    ]
    # A range that only holds the new day shows it; one that only holds the old day does not.
    assert when(await between(api, "2026-04-01", "2026-04-01")) == [("2026-04-01", "10:00:00")]
    assert await between(api, "2026-03-30", "2026-03-30") == []
    # Moving it again replaces the move.
    await api.ada.put(
        f"/api/events/{series['id']}/occurrences/2026-03-30",
        json={"starts_on": "2026-03-31", "start_time": "18:30"},
    )
    assert when(await between(api, "2026-03-30", "2026-04-02")) == [("2026-03-31", "18:30:00")]


async def test_one_occurrence_can_be_cancelled_without_touching_the_others(api: Api) -> None:
    series = await make(api)
    path = f"/api/events/{series['id']}/occurrences/2026-03-30"
    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.delete(path)).status_code == 204
    assert when(await between(api, "2026-03-23", "2026-04-06")) == [
        ("2026-03-23", "18:30:00"),
        ("2026-04-06", "18:30:00"),
    ]


async def test_only_a_day_of_the_series_can_be_moved_or_cancelled(api: Api) -> None:
    series = await make(api)
    off = f"/api/events/{series['id']}/occurrences/2026-03-31"
    assert (await api.ada.delete(off)).status_code == 404
    assert (await api.ada.put(off, json={"starts_on": "2026-04-01"})).status_code == 404
    single = await make(api, repeat=None)
    on_single = f"/api/events/{single['id']}/occurrences/2026-03-23"
    assert (await api.ada.delete(on_single)).status_code == 404
    backwards = {"starts_on": "2026-04-02", "ends_on": "2026-04-01"}
    path = f"/api/events/{series['id']}/occurrences/2026-03-30"
    assert (await api.ada.put(path, json=backwards)).status_code == 422


async def test_editing_the_series_keeps_the_moved_and_cancelled_ones(api: Api) -> None:
    series = await make(api)
    base = f"/api/events/{series['id']}/occurrences"
    await api.ada.delete(f"{base}/2026-03-30")
    await api.ada.put(f"{base}/2026-04-06", json={"starts_on": "2026-04-07", "start_time": "09:00"})
    stored = (await api.ada.get(f"/api/events/{series['id']}")).json()
    await api.ada.put(f"/api/events/{series['id']}", json={**stored, "location": "Casa"})
    listed = await between(api, "2026-03-23", "2026-04-13")
    assert when(listed) == [
        ("2026-03-23", "18:30:00"),
        ("2026-04-07", "09:00:00"),
        ("2026-04-13", "18:30:00"),
    ]
    assert {event["location"] for event in listed} == {"Casa"}


async def test_an_event_of_several_days_repeats_whole(api: Api) -> None:
    await make(
        api,
        title="Escapada",
        starts_on="2026-10-30",
        ends_on="2026-11-01",
        start_time=None,
        end_time=None,
        repeat="monthly",
    )
    listed = await between(api, "2026-12-01", "2026-12-01")
    assert [(e["starts_on"], e["ends_on"]) for e in listed] == [("2026-11-30", "2026-12-02")]


async def test_the_last_occurrence_can_be_moved_past_the_last_day(api: Api) -> None:
    series = await make(api, repeat_until="2026-04-20")
    moved = await api.ada.put(
        f"/api/events/{series['id']}/occurrences/2026-04-20", json={"starts_on": "2026-04-22"}
    )
    assert moved.status_code == 200, moved.text
    assert [e["starts_on"] for e in await between(api, "2026-04-13", "2026-04-30")] == [
        "2026-04-13",
        "2026-04-22",
    ]
    today = await api.ada.get("/api/today?date=2026-04-22")
    assert [e["title"] for e in today.json()["events"]] == ["Fisio"]


async def test_a_range_of_days_must_be_a_sensible_one(api: Api) -> None:
    await make(api)
    assert (await api.ada.get("/api/events?start=2026-04-01&end=2026-03-01")).status_code == 422
    too_wide = await api.ada.get("/api/events?start=2026-01-01&end=9999-12-31")
    assert too_wide.status_code == 422
    assert (await api.ada.get("/api/events?start=2026-01-01&end=2027-12-31")).status_code == 200
