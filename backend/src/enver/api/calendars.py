"""External calendars: someone's other calendars, read through their private iCal address.

Their events appear in the agenda (`GET /api/events`) and on the home screen (`GET /api/today`)
next to one's own, marked as external, and are never copied into Enver: they are read again
every few minutes, and changed only where they live.

The address is a secret of its owner (whoever has it reads the calendar), so:

- it is kept only in the owner's row, never in settings, logs or traces, and the API never
  returns it once saved (only its host, to recognise it);
- it is not part of an account's copy (`api/backup.py`): an export is a file that travels;
- the copies kept in memory are found by a hash of it, and what is logged about a calendar
  that fails is the reason and the host, never the address. (Logfire does not trace outgoing
  `httpx` requests here; if `instrument_httpx()` is ever added, it must skip these.)

Reading is tolerant: a calendar that does not answer, answers with an error or with something
that is not a calendar leaves the agenda with one's own events and says which one failed. Only
`https` addresses of public hosts are read (a webcal address is the same over https), with a
time limit, a size limit and few redirects.
"""

import asyncio
import datetime as dt
import hashlib
import ipaddress
import time
from dataclasses import dataclass
from typing import Annotated
from urllib.parse import urljoin, urlsplit

import asyncpg
import httpx
import icalendar
import logfire
from fastapi import APIRouter, status
from pydantic import BaseModel, Field, StringConstraints, field_validator

from ..auth.deps import CurrentUser
from ..ical import NotACalendar, Occurrence, occurrences_between, parse
from .common import RowId, fetch_id, not_found
from .deps import ConnectionDep

router = APIRouter(tags=["calendars"])

#: How long a calendar read is used before reading it again, in seconds.
FRESH_FOR = 300.0
#: How long a calendar that failed is left alone before trying again, in seconds.
RETRY_AFTER = 60.0
#: The longest a read may take, all of it, in seconds. Short: the request that reads holds a
#: database connection meanwhile (the signed-in user's), and the pool is small.
READ_TIMEOUT = 6.0
MAX_BYTES = 10 * 1024 * 1024
MAX_REDIRECTS = 3
URL_LENGTH = 2000

#: How the requests are sent: tests put an `httpx.MockTransport` here.
transport: httpx.AsyncBaseTransport | None = None


# Models --------------------------------------------------------------------------------------


def _address(value: str) -> str:
    """A calendar's address as it is read: `webcal://` is `https://`; only https, public hosts."""
    url = value.strip()
    if url[:9].lower() == "webcal://":
        url = "https://" + url[9:]
    if any(ord(char) <= 0x20 or ord(char) == 0x7F for char in url):
        raise ValueError("The address cannot have spaces or control characters.")
    parts = urlsplit(url)
    if parts.scheme.lower() != "https" or not parts.hostname:
        raise ValueError("The address must start with https:// or webcal://.")
    try:
        _ = parts.port  # out of range raises
        parts.hostname.encode("idna")  # a label too long raises
    except ValueError as error:
        raise ValueError("The address's host or port is not valid.") from error
    if not _public_name(parts.hostname):
        raise ValueError("The address must be on a public host.")
    if len(url) > URL_LENGTH:
        raise ValueError(f"The address can have at most {URL_LENGTH} characters.")
    return url


def _public_name(host: str) -> bool:
    """Whether `host` can be a public host by its name alone (resolving it comes later)."""
    host = host.rstrip(".").lower()
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        return "." in host


type Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class ExternalCalendarInput(BaseModel):
    name: Name
    #: The calendar's private iCal address (`https://…` or `webcal://…`). Never returned.
    url: str = Field(max_length=URL_LENGTH + 20)

    @field_validator("url")
    @classmethod
    def _readable(cls, value: str) -> str:
        return _address(value)


class ExternalCalendarUpdate(BaseModel):
    name: Name
    #: A new private address; `null` (or left out) keeps the saved one, which is never returned.
    url: str | None = Field(default=None, max_length=URL_LENGTH + 20)

    @field_validator("url")
    @classmethod
    def _readable(cls, value: str | None) -> str | None:
        return None if value is None else _address(value)


class CalendarRef(BaseModel):
    """Which external calendar something comes from."""

    id: int
    name: str


class ExternalCalendar(CalendarRef):
    #: The host of its address, to recognise it; the address itself is never returned.
    host: str
    #: Whether it could be read just now (a read of the last few minutes counts).
    available: bool


# Reading -------------------------------------------------------------------------------------


class Unavailable(Exception):  # it is a state, not a mistake of ours
    """The calendar could not be read; the message says why, without the address."""


@dataclass(frozen=True)
class _Read:
    calendar: icalendar.Calendar | None  # None: it failed
    at: float

    def still_good(self, now: float) -> bool:
        return now - self.at < (FRESH_FOR if self.calendar is not None else RETRY_AFTER)


_reads: dict[str, _Read] = {}
_locks: dict[str, asyncio.Lock] = {}


def forget_reads() -> None:
    """Forget every calendar read (for tests: the next request reads again)."""
    _reads.clear()
    _locks.clear()


async def read(url: str) -> icalendar.Calendar | None:
    """The calendar at `url`, from a recent read if there is one; `None` if it cannot be read.

    Requests that need the same calendar at once wait for one read instead of each making one.
    """
    key = hashlib.sha256(url.encode()).hexdigest()
    found = _reads.get(key)
    if found is not None and found.still_good(time.monotonic()):
        return found.calendar
    async with _locks.setdefault(key, asyncio.Lock()):
        found = _reads.get(key)
        if found is not None and found.still_good(time.monotonic()):
            return found.calendar
        host = urlsplit(url).hostname
        with logfire.span("read external calendar from {host}", host=host) as span:
            try:
                async with asyncio.timeout(READ_TIMEOUT):
                    data = await _download(url)
                calendar = await asyncio.to_thread(parse, data)
            except Exception as error:  # a calendar that fails never fails the page
                reason = _reason(error)
                span.set_attribute("reason", reason)
                logfire.warn("External calendar unavailable: {reason}", reason=reason, host=host)
                calendar = None
            else:
                span.set_attribute("bytes", len(data))
        now = time.monotonic()
        for stale in [k for k, v in _reads.items() if not v.still_good(now)]:
            del _reads[stale]
            if stale in _locks and not _locks[stale].locked():
                del _locks[stale]
        _reads[key] = _Read(calendar, now)
        return calendar


def _reason(error: Exception) -> str:
    """Why a read failed, in words that never carry the address."""
    match error:
        case Unavailable() | NotACalendar():
            return str(error)
        case TimeoutError() | httpx.TimeoutException():
            return "It took too long to answer."
        case httpx.HTTPError() | OSError():
            return f"Could not connect ({type(error).__name__})."
        case _:
            return f"Could not be read ({type(error).__name__})."


async def _download(url: str) -> bytes:
    headers = {"Accept": "text/calendar, */*;q=0.5", "User-Agent": "Enver calendar reader"}
    timeout = httpx.Timeout(READ_TIMEOUT, connect=3.0)
    # No proxies or .netrc from the environment for an address someone typed.
    async with httpx.AsyncClient(
        transport=transport, timeout=timeout, headers=headers, trust_env=False
    ) as client:
        for _ in range(MAX_REDIRECTS + 1):
            target, host_header, host = await _pinned(url)
            async with client.stream(
                "GET", target, headers={"Host": host_header}, extensions={"sni_hostname": host}
            ) as response:
                if response.is_redirect and "location" in response.headers:
                    try:
                        url = _address(urljoin(url, response.headers["location"]))
                    except ValueError as error:
                        raise Unavailable("It redirects to an address that is not read.") from error
                    continue
                if response.status_code != status.HTTP_200_OK:
                    raise Unavailable(f"It answered with HTTP {response.status_code}.")
                chunks, size = [], 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise Unavailable(f"It is larger than {MAX_BYTES // 2**20} MB.")
                    chunks.append(chunk)
                return b"".join(chunks)
    raise Unavailable("It redirects too many times.")


async def _pinned(url: str) -> tuple[str, str, str]:
    """`url` pointed at the address its host resolves to, checked to be public, and the `Host`
    header to send, and the host's name. Connecting to the address that was checked, instead of resolving the name
    again, leaves no room for the name to change in between (DNS rebinding); TLS still checks
    the certificate against the host's name (`sni_hostname`)."""
    parts = urlsplit(url)
    host = parts.hostname or ""
    port = parts.port or 443
    try:
        addresses = await resolve(host, port)
    except OSError as error:
        raise Unavailable("Its host could not be found.") from error
    if not addresses or not all(ipaddress.ip_address(a).is_global for a in addresses):
        raise Unavailable("Its host is not a public one.")
    address = ipaddress.ip_address(addresses[0])
    shown = f"[{address}]" if address.version == 6 else str(address)
    userinfo, _, hostport = parts.netloc.rpartition("@")
    netloc = f"{userinfo}@{shown}:{port}" if userinfo else f"{shown}:{port}"
    return parts._replace(netloc=netloc).geturl(), hostport.lower(), host


async def resolve(host: str, port: int) -> list[str]:
    """The addresses `host` resolves to (tests replace it: they never use the network)."""
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=0)
    return [str(info[4][0]).split("%")[0] for info in infos]


async def _calendars(conn: asyncpg.Connection, user_id: int) -> list[tuple[CalendarRef, str]]:
    rows = await conn.fetch(
        "SELECT id, name, url FROM external_calendars WHERE user_id = $1 ORDER BY name, id",
        user_id,
    )
    return [(CalendarRef(id=row["id"], name=row["name"]), row["url"]) for row in rows]


async def external_between(
    conn: asyncpg.Connection, user_id: int, start: dt.date, end: dt.date, zone: dt.tzinfo
) -> tuple[list[tuple[CalendarRef, Occurrence]], list[CalendarRef]]:
    """The occurrences of the user's external calendars with a day in [start, end] (days and
    times in `zone`), each with its calendar, and the calendars that could not be read."""
    calendars = await _calendars(conn, user_id)
    if not calendars:
        return [], []
    reads = await asyncio.gather(*(read(url) for _, url in calendars))
    found: list[tuple[CalendarRef, Occurrence]] = []
    unavailable = []
    for (ref, _), calendar in zip(calendars, reads, strict=True):
        if calendar is None:
            unavailable.append(ref)
            continue
        occurrences = await asyncio.to_thread(occurrences_between, calendar, start, end, zone)
        found.extend((ref, occurrence) for occurrence in occurrences)
    return found, unavailable


# Routes --------------------------------------------------------------------------------------


async def _described(ref: CalendarRef, url: str) -> ExternalCalendar:
    available = await read(url) is not None
    return ExternalCalendar(
        id=ref.id, name=ref.name, host=urlsplit(url).hostname or "", available=available
    )


@router.get("/calendars")
async def list_calendars(user: CurrentUser, conn: ConnectionDep) -> list[ExternalCalendar]:
    """The external calendars by name, each with whether it can be read now."""
    calendars = await _calendars(conn, user.id)
    return list(await asyncio.gather(*(_described(ref, url) for ref, url in calendars)))


@router.post("/calendars", status_code=status.HTTP_201_CREATED)
async def create_calendar(
    calendar: ExternalCalendarInput, user: CurrentUser, conn: ConnectionDep
) -> ExternalCalendar:
    """Add an external calendar by its private iCal address. It is read at once, so the answer
    says whether the address works (`available`); one that does not is kept all the same."""
    calendar_id = await fetch_id(
        conn,
        "INSERT INTO external_calendars (user_id, name, url) VALUES ($1, $2, $3) RETURNING id",
        user.id,
        calendar.name,
        calendar.url,
    )
    return await _described(CalendarRef(id=calendar_id, name=calendar.name), calendar.url)


@router.put("/calendars/{calendar_id}")
async def update_calendar(
    calendar_id: RowId, calendar: ExternalCalendarUpdate, user: CurrentUser, conn: ConnectionDep
) -> ExternalCalendar:
    """Rename an external calendar, or give it a new address (`url`; `null` keeps it)."""
    url = await conn.fetchval(
        """
        UPDATE external_calendars SET name = $3, url = COALESCE($4, url)
        WHERE id = $1 AND user_id = $2
        RETURNING url
        """,
        calendar_id,
        user.id,
        calendar.name,
        calendar.url,
    )
    if url is None:
        raise not_found("Calendar")
    return await _described(CalendarRef(id=calendar_id, name=calendar.name), url)


@router.delete("/calendars/{calendar_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_calendar(calendar_id: RowId, user: CurrentUser, conn: ConnectionDep) -> None:
    """Stop showing an external calendar. Nothing of it was copied: nothing else goes."""
    deleted = await conn.fetchval(
        "DELETE FROM external_calendars WHERE id = $1 AND user_id = $2 RETURNING id",
        calendar_id,
        user.id,
    )
    if deleted is None:
        raise not_found("Calendar")
