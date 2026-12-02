"""External calendars: saved by their private address, read (never copied) into the agenda.

The feeds are the made-up ones in `tests/calendars/`; no test uses the network (`conftest.py`).
"""

from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from enver.api import calendars

from .conftest import Api

FEEDS = Path(__file__).parent / "calendars"
#: A made-up private address: its secret part must never come back from the API.
SECRET = "private-4f1c9e2b7a"
ADDRESS = f"https://calendario.example/ical/{SECRET}/basic.ics"


class Server:
    """Answers each address with a feed (or a function), and counts the requests."""

    def __init__(self) -> None:
        self.routes: dict[str, Callable[[], httpx.Response]] = {}
        self.requests: list[str] = []

    def serve(self, url: str, feed: str) -> None:
        body = (FEEDS / feed).read_bytes()
        self.routes[url] = lambda: httpx.Response(200, content=body)

    def handle(self, request: httpx.Request) -> httpx.Response:
        # The request goes to the address that was checked, naming its host in `Host`.
        assert request.url.host == "93.184.215.14"
        assert request.extensions["sni_hostname"] == request.headers["host"].split(":")[0]
        url = str(request.url.copy_with(host=request.headers["host"]))
        self.requests.append(url)
        answer = self.routes.get(url)
        return answer() if answer else httpx.Response(404)


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> Server:
    found = Server()
    monkeypatch.setattr(calendars, "transport", httpx.MockTransport(found.handle))
    return found


async def madrid(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    profile["timezone"] = "Europe/Madrid"
    assert (await api.ada.put("/api/profile", json=profile)).status_code == 200


async def add(api: Api, name: str = "Trabajo", url: str = ADDRESS) -> dict:
    response = await api.ada.post("/api/calendars", json={"name": name, "url": url})
    assert response.status_code == 201, response.text
    return response.json()


# The address ----------------------------------------------------------------------------------


async def test_the_address_is_never_returned_once_saved(api: Api, server: Server) -> None:
    server.serve(ADDRESS, "recurring.ics")
    created = await add(api)
    assert created == {
        "id": created["id"],
        "name": "Trabajo",
        "host": "calendario.example",
        "available": True,
    }
    renamed = await api.ada.put(f"/api/calendars/{created['id']}", json={"name": "Clases"})
    for response in (
        renamed,
        await api.ada.get("/api/calendars"),
        await api.ada.get("/api/events?start=2026-10-01&end=2026-10-31"),
        await api.ada.get("/api/today?date=2026-10-05"),
        await api.ada.get("/api/export"),
    ):
        assert response.status_code == 200
        assert SECRET not in response.text
        assert "basic.ics" not in response.text


async def test_renaming_keeps_the_address_and_a_new_one_replaces_it(
    api: Api, server: Server
) -> None:
    other = "https://otro.example/feed.ics"
    server.serve(ADDRESS, "recurring.ics")
    server.serve(other, "all_day.ics")
    created = await add(api)
    path = f"/api/calendars/{created['id']}"

    renamed = await api.ada.put(path, json={"name": "Clases", "url": None})
    assert renamed.json() | {"id": 0} == {
        "id": 0,
        "name": "Clases",
        "host": "calendario.example",
        "available": True,
    }
    moved = await api.ada.put(path, json={"name": "Clases", "url": other})
    assert moved.json()["host"] == "otro.example"
    events = (await api.ada.get("/api/events?start=2026-10-14&end=2026-10-14")).json()
    assert [event["title"] for event in events] == ["Día de mudanza"]


async def test_a_webcal_address_is_read_over_https(api: Api, server: Server) -> None:
    server.serve(ADDRESS, "recurring.ics")
    created = await add(api, url=ADDRESS.replace("https://", "webcal://"))
    assert created["available"] is True
    assert server.requests == [ADDRESS]


@pytest.mark.parametrize(
    "url",
    [
        "http://calendario.example/basic.ics",
        "ftp://calendario.example/basic.ics",
        "calendario.example/basic.ics",
        "https:///basic.ics",
        "https://localhost/basic.ics",
        "https://127.0.0.1/basic.ics",
        "https://10.0.0.8/basic.ics",
        "https://169.254.169.254/latest",
        "https://[::1]/basic.ics",
        "https://servidor/basic.ics",
        "https://calendario.example/" + "a" * 2000,
        "https://calendario.example:99999/basic.ics",
        "https://" + "a" * 64 + ".example/basic.ics",
        "https://calendario.example/a\u0001b.ics",
        "https://calendario.example/a b.ics",
    ],
)
async def test_only_https_addresses_of_public_hosts_are_saved(api: Api, url: str) -> None:
    response = await api.ada.post("/api/calendars", json={"name": "Trabajo", "url": url})
    assert response.status_code == 422
    assert (await api.ada.get("/api/calendars")).json() == []


async def test_a_name_is_needed(api: Api) -> None:
    response = await api.ada.post("/api/calendars", json={"name": "   ", "url": ADDRESS})
    assert response.status_code == 422


async def test_deleting_a_calendar_takes_its_events_away(api: Api, server: Server) -> None:
    server.serve(ADDRESS, "all_day.ics")
    created = await add(api)
    path = f"/api/calendars/{created['id']}"
    assert (await api.ada.delete(path)).status_code == 204
    assert (await api.ada.delete(path)).status_code == 404
    assert (await api.ada.put(path, json={"name": "Otra"})).status_code == 404
    assert (await api.ada.get("/api/calendars")).json() == []
    assert (await api.ada.get("/api/events?start=2026-10-14&end=2026-10-14")).json() == []


# In the agenda --------------------------------------------------------------------------------


async def test_external_events_come_with_ones_own_marked_and_without_an_id(
    api: Api, server: Server
) -> None:
    await madrid(api)
    server.serve(ADDRESS, "recurring.ics")
    calendar = await add(api, "Clases")
    own = (
        await api.ada.post(
            "/api/events",
            json={"title": "Dentista", "starts_on": "2026-10-05", "start_time": "18:30"},
        )
    ).json()

    events = (await api.ada.get("/api/events?start=2026-10-05&end=2026-10-05")).json()
    assert [(e["title"], e["start_time"], e["id"]) for e in events] == [
        # One's own goes first at the same time.
        ("Dentista", "18:30:00", own["id"]),
        ("Clase de cerámica", "18:30:00", None),
    ]
    assert events[0]["external"] is None
    external = events[1]
    assert external["external"]["calendar_id"] == calendar["id"]
    assert external["external"]["calendar_name"] == "Clases"
    assert external["external"]["uid"].startswith("weekly-class@enver.test/")
    assert external["end_time"] == "19:30:00"
    assert external["location"] == "Taller del barrio"
    assert external["repeat"] is None


async def test_the_agenda_shows_exceptions_all_day_events_and_the_clock_change(
    api: Api, server: Server
) -> None:
    await madrid(api)
    server.serve(ADDRESS, "recurring.ics")
    server.serve("https://otro.example/dias.ics", "all_day.ics")
    await add(api, "Clases")
    await add(api, "Días", "https://otro.example/dias.ics")

    events = (await api.ada.get("/api/events?start=2026-10-12&end=2026-10-27")).json()
    assert [(e["title"], e["starts_on"], e["ends_on"], e["start_time"]) for e in events] == [
        ("Día de mudanza", "2026-10-14", None, None),
        ("Viaje a la costa", "2026-10-16", "2026-10-18", None),
        ("Sin fin indicado", "2026-10-20", None, None),
        ("Clase de cerámica (cambiada)", "2026-10-21", None, "20:00:00"),
        ("Aniversario inventado", "2026-10-22", None, None),
        ("Clase de cerámica", "2026-10-26", None, "18:30:00"),
    ]


async def test_today_brings_the_days_external_events(api: Api, server: Server) -> None:
    await madrid(api)
    server.serve(ADDRESS, "clock_change.ics")
    await add(api, "Remoto")
    today = (await api.ada.get("/api/today?date=2026-10-26")).json()
    assert [(e["title"], e["start_time"]) for e in today["events"]] == [
        ("Reunión con otra zona", "15:00:00")
    ]
    assert today["unavailable_calendars"] == []


# When a calendar fails ------------------------------------------------------------------------


def failing(answer: Callable[[httpx.Request], httpx.Response]) -> httpx.MockTransport:
    return httpx.MockTransport(answer)


def timeout(request: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("slow", request=request)


def refused(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("refused", request=request)


@pytest.mark.parametrize(
    "answer",
    [
        lambda _: httpx.Response(500),
        lambda _: httpx.Response(404),
        lambda _: httpx.Response(200, content=b"<html>Sign in</html>"),
        timeout,
        refused,
    ],
    ids=["error", "gone", "not-a-calendar", "timeout", "refused"],
)
async def test_a_calendar_that_fails_leaves_ones_own_events_and_says_so(
    api: Api, monkeypatch: pytest.MonkeyPatch, answer: Callable[[httpx.Request], httpx.Response]
) -> None:
    monkeypatch.setattr(calendars, "transport", failing(answer))
    created = await add(api, "Clases")
    assert created["available"] is False
    await api.ada.post("/api/events", json={"title": "Dentista", "starts_on": "2026-10-05"})

    events = (await api.ada.get("/api/events?start=2026-10-05&end=2026-10-05")).json()
    assert [event["title"] for event in events] == ["Dentista"]
    today = (await api.ada.get("/api/today?date=2026-10-05")).json()
    assert [event["title"] for event in today["events"]] == ["Dentista"]
    assert today["unavailable_calendars"] == [{"id": created["id"], "name": "Clases"}]
    assert [c["available"] for c in (await api.ada.get("/api/calendars")).json()] == [False]


async def test_one_calendar_failing_does_not_hide_another(api: Api, server: Server) -> None:
    server.serve(ADDRESS, "all_day.ics")
    await add(api, "Días")
    broken = await add(api, "Roto", "https://roto.example/feed.ics")
    today = (await api.ada.get("/api/today?date=2026-10-14")).json()
    assert [event["title"] for event in today["events"]] == ["Día de mudanza"]
    assert today["unavailable_calendars"] == [{"id": broken["id"], "name": "Roto"}]


async def test_a_host_that_resolves_to_a_private_address_is_not_read(
    api: Api, server: Server, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def private(host: str, port: int) -> list[str]:
        return ["192.168.1.10"]

    monkeypatch.setattr(calendars, "resolve", private)
    server.serve(ADDRESS, "recurring.ics")
    assert (await add(api))["available"] is False
    assert server.requests == []


@pytest.mark.parametrize(
    "location",
    ["http://calendario.example/basic.ics", "https://127.0.0.1/basic.ics"],
)
async def test_a_redirect_to_an_address_that_is_not_read_fails(
    api: Api, server: Server, location: str
) -> None:
    server.routes[ADDRESS] = lambda: httpx.Response(302, headers={"Location": location})
    assert (await add(api))["available"] is False
    assert server.requests == [ADDRESS]


async def test_a_redirect_to_a_public_https_address_is_followed(api: Api, server: Server) -> None:
    server.routes[ADDRESS] = lambda: httpx.Response(301, headers={"Location": "/nuevo.ics"})
    server.serve("https://calendario.example/nuevo.ics", "all_day.ics")
    assert (await add(api))["available"] is True


async def test_a_redirect_loop_gives_up(api: Api, server: Server) -> None:
    server.routes[ADDRESS] = lambda: httpx.Response(302, headers={"Location": ADDRESS})
    assert (await add(api))["available"] is False
    assert len(server.requests) == calendars.MAX_REDIRECTS + 1


async def test_a_calendar_too_large_is_not_read(
    api: Api, server: Server, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(calendars, "MAX_BYTES", 100)
    server.serve(ADDRESS, "recurring.ics")
    assert (await add(api))["available"] is False


# The short-lived copy -------------------------------------------------------------------------


async def test_a_calendar_is_read_once_every_few_minutes(
    api: Api, server: Server, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [1000.0]
    monkeypatch.setattr(calendars.time, "monotonic", lambda: clock[0])
    server.serve(ADDRESS, "all_day.ics")
    await add(api)
    for _ in range(3):
        await api.ada.get("/api/events?start=2026-10-14&end=2026-10-14")
        await api.ada.get("/api/today?date=2026-10-14")
    assert len(server.requests) == 1

    clock[0] += calendars.FRESH_FOR
    await api.ada.get("/api/events?start=2026-10-14&end=2026-10-14")
    assert len(server.requests) == 2


async def test_a_failing_calendar_is_tried_again_after_a_minute(
    api: Api, server: Server, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [1000.0]
    monkeypatch.setattr(calendars.time, "monotonic", lambda: clock[0])
    await add(api)  # Nothing served yet: 404.
    server.serve(ADDRESS, "all_day.ics")
    await api.ada.get("/api/today?date=2026-10-14")
    assert len(server.requests) == 1

    clock[0] += calendars.RETRY_AFTER
    today = (await api.ada.get("/api/today?date=2026-10-14")).json()
    assert [event["title"] for event in today["events"]] == ["Día de mudanza"]
    assert today["unavailable_calendars"] == []
    assert len(server.requests) == 2


async def test_a_feed_that_breaks_the_reader_is_unavailable_not_an_error(
    api: Api, server: Server
) -> None:
    bad = (
        b"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//t//t//ES\r\n"
        b"X-WR-TIMEZONE:Not/AZone\r\nEND:VCALENDAR\r\n"
    )
    server.routes[ADDRESS] = lambda: httpx.Response(200, content=bad)
    created = await add(api, "Roto")
    assert created["available"] is False
    today = await api.ada.get("/api/today?date=2026-10-14")
    assert today.status_code == 200
    assert today.json()["unavailable_calendars"] == [{"id": created["id"], "name": "Roto"}]
    assert (await api.ada.get("/api/calendars")).status_code == 200


async def test_whatever_goes_wrong_reading_a_calendar_leaves_it_unavailable(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(request: httpx.Request) -> httpx.Response:
        raise RuntimeError("unexpected")

    monkeypatch.setattr(calendars, "transport", httpx.MockTransport(broken))
    created = await add(api, "Roto")
    assert created["available"] is False
    events = await api.ada.get("/api/events?start=2026-10-14&end=2026-10-14")
    assert (events.status_code, events.json()) == (200, [])


async def test_a_redirect_to_an_impossible_port_fails(api: Api, server: Server) -> None:
    server.routes[ADDRESS] = lambda: httpx.Response(
        302, headers={"Location": "https://otro.example:99999/feed.ics"}
    )
    assert (await add(api))["available"] is False
