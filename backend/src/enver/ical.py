"""Reading an iCal feed (an external calendar): which events fall on which days, pure code.

The feed is read as its owner wrote it, with `recurring_ical_events` doing the expansion:
repeating events (RRULE, RDATE), excluded days (EXDATE), moved occurrences (RECURRENCE-ID) and
time zones, with their clock changes, defined in the feed or by name. What this module adds:

- A cancelled event or occurrence (`STATUS:CANCELLED`) is left out.
- Times are shown in the person's time zone; a time without a zone (a "floating" one) is taken
  as theirs. An all-day event keeps its days whatever the zone.
- An all-day event's end date is exclusive (RFC 5545): one from the 16th to the 19th lasts until
  the 18th. A timed event that ends at midnight ends on the day it started.
- Texts are cut to what an event of Enver holds, and one without a title gets one.
"""

import datetime as dt
from dataclasses import dataclass, replace
from typing import NamedTuple

import icalendar
import recurring_ical_events
import x_wr_timezone

#: What an event of Enver holds (api/agenda.py, `EventFields`).
TITLE_LENGTH = 200
LOCATION_LENGTH = 300
NOTES_LENGTH = 4000
UNTITLED = "Sin título"


class NotACalendar(ValueError):
    """The data is not an iCal calendar (an error page, an address book, nothing)."""


@dataclass(frozen=True)
class Occurrence:
    """One event, or one occurrence of a repeating one, as days and local times."""

    #: The event's UID and the occurrence's start: tells occurrences apart.
    uid: str
    title: str
    location: str
    notes: str
    starts_on: dt.date
    #: The last day, when it is not the first.
    ends_on: dt.date | None
    #: Both `None` for an all-day event.
    start_time: dt.time | None
    end_time: dt.time | None


class _Days(NamedTuple):
    starts_on: dt.date
    ends_on: dt.date | None
    start_time: dt.time | None
    end_time: dt.time | None


def parse(data: bytes) -> icalendar.Calendar:
    """The calendar in `data`, with Google's `X-WR-TIMEZONE` applied, or `NotACalendar`."""
    try:
        calendar = icalendar.Calendar.from_ical(data)
        if not isinstance(calendar, icalendar.Calendar) or calendar.name != "VCALENDAR":
            raise NotACalendar("Not an iCal calendar.")
        # An unknown X-WR-TIMEZONE fails here, with the rest of what makes it unreadable.
        return x_wr_timezone.to_standard(calendar)
    except NotACalendar:
        raise
    except Exception as error:  # icalendar raises ValueError, KeyError and others
        raise NotACalendar("Not an iCal calendar.") from error


def occurrences_between(
    calendar: icalendar.Calendar, start: dt.date, end: dt.date, zone: dt.tzinfo
) -> list[Occurrence]:
    """The occurrences with at least one day in [start, end] (days in `zone`), in the order
    they start. A malformed event is skipped, not the whole calendar, where the expansion can
    tell it apart; when it cannot, the calendar is `NotACalendar`, never a crash."""
    try:
        # A day around the range: a timed event's local day may differ from its day in the feed.
        components = recurring_ical_events.of(calendar, skip_bad_series=True).between(
            start - dt.timedelta(days=1), end + dt.timedelta(days=2)
        )
    except Exception as error:  # whatever a third party's feed makes it raise
        raise NotACalendar("The calendar's events cannot be read.") from error
    found = []
    seen: set[str] = set()
    for component in components:
        if str(component.get("STATUS", "")).upper() == "CANCELLED":
            continue
        occurrence = _occurrence_or_none(component, zone)
        if occurrence is None:
            continue
        if occurrence.starts_on <= end and (occurrence.ends_on or occurrence.starts_on) >= start:
            # A feed may repeat a UID: each occurrence still has a key of its own.
            uid, copy = occurrence.uid, 1
            while uid in seen:
                copy += 1
                uid = f"{occurrence.uid}#{copy}"
            seen.add(uid)
            found.append(replace(occurrence, uid=uid))
    return sorted(
        found,
        key=lambda o: (o.starts_on, o.start_time is not None, o.start_time or dt.time(), o.uid),
    )


def _occurrence_or_none(event: icalendar.Component, zone: dt.tzinfo) -> Occurrence | None:
    """The occurrence, or `None` for a malformed event, which is left out."""
    try:
        return _occurrence(event, zone)
    except Exception:  # whatever a third party's malformed event raises
        return None


def _value(event: icalendar.Component, key: str) -> object:
    """A property's value (`.dt`), or `None` without it."""
    found = event.get(key)
    return getattr(found, "dt", None) if found is not None else None


def _moment(event: icalendar.Component, key: str) -> dt.date | None:
    """A date or date-time property, or `None` without it (or with another kind of value)."""
    value = _value(event, key)
    return value if isinstance(value, dt.date) else None


def _occurrence(event: icalendar.Component, zone: dt.tzinfo) -> Occurrence:
    start = _moment(event, "DTSTART")
    if start is None:
        raise ValueError("An event without a start.")
    end = _moment(event, "DTEND")
    found = _value(event, "DURATION")
    duration = found if isinstance(found, dt.timedelta) else None
    if isinstance(start, dt.datetime):
        when = _timed(start, end, duration, zone)
    else:
        when = _all_day(start, end, duration)
    recurrence = _moment(event, "RECURRENCE-ID") or start
    return Occurrence(
        uid=f"{event.get('UID', '')}/{recurrence.isoformat()}",
        title=_text(event, "SUMMARY", TITLE_LENGTH) or UNTITLED,
        location=_text(event, "LOCATION", LOCATION_LENGTH),
        notes=_text(event, "DESCRIPTION", NOTES_LENGTH),
        **when._asdict(),
    )


def _text(event: icalendar.Component, key: str, length: int) -> str:
    value = event.get(key, "")
    if isinstance(value, list):  # the property is repeated: the first one counts
        value = value[0] if value else ""
    return str(value).strip()[:length]


def _all_day(
    start: dt.date, end: dt.date | dt.datetime | None, duration: dt.timedelta | None
) -> _Days:
    if isinstance(end, dt.datetime):
        end = end.date()
    if end is None:
        end = start + (duration if duration is not None else dt.timedelta(days=1))
    # The end date is exclusive: the event's last day is the one before.
    last = end - dt.timedelta(days=1)
    return _Days(
        starts_on=start,
        ends_on=last if last > start else None,
        start_time=None,
        end_time=None,
    )


def _timed(
    start: dt.datetime,
    end: dt.date | dt.datetime | None,
    duration: dt.timedelta | None,
    zone: dt.tzinfo,
) -> _Days:
    begins = _local(start, zone)
    if isinstance(end, dt.datetime):
        ends: dt.datetime | None = _local(end, zone)
    elif duration is not None:
        # Exact time: an hour across a clock change is still an hour.
        ends = (begins.astimezone(dt.UTC) + duration).astimezone(zone)
    else:
        ends = None
    if ends is None or ends <= begins:
        return _Days(
            starts_on=begins.date(),
            ends_on=None,
            start_time=_clock(begins),
            end_time=None,
        )
    last = ends.date()
    if ends.time() == dt.time() and last > begins.date():
        # Ending at midnight, its last day is the one before.
        last -= dt.timedelta(days=1)
    return _Days(
        starts_on=begins.date(),
        ends_on=last if last > begins.date() else None,
        start_time=_clock(begins),
        end_time=_clock(ends),
    )


def _local(moment: dt.datetime, zone: dt.tzinfo) -> dt.datetime:
    """`moment` in `zone`; one without a zone is already the person's local time."""
    if moment.tzinfo is None:
        return moment.replace(tzinfo=zone)
    return moment.astimezone(zone)


def _clock(moment: dt.datetime) -> dt.time:
    return moment.time().replace(second=0, microsecond=0)
