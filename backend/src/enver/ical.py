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
from dataclasses import dataclass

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


def parse(data: bytes) -> icalendar.Calendar:
    """The calendar in `data`, with Google's `X-WR-TIMEZONE` applied, or `NotACalendar`."""
    try:
        calendar = icalendar.Calendar.from_ical(data)
    except Exception as error:  # icalendar raises ValueError, but also KeyError and others
        raise NotACalendar("Not an iCal calendar.") from error
    if not isinstance(calendar, icalendar.Calendar) or calendar.name != "VCALENDAR":
        raise NotACalendar("Not an iCal calendar.")
    return x_wr_timezone.to_standard(calendar)


def occurrences_between(
    calendar: icalendar.Calendar, start: dt.date, end: dt.date, zone: dt.tzinfo
) -> list[Occurrence]:
    """The occurrences with at least one day in [start, end] (days in `zone`), in the order
    they start. A malformed event is skipped, not the whole calendar."""
    # A day around the range: a timed event's local day may differ from its day in the feed.
    components = recurring_ical_events.of(calendar).between(
        start - dt.timedelta(days=1), end + dt.timedelta(days=2)
    )
    found = []
    for component in components:
        if str(component.get("STATUS", "")).upper() == "CANCELLED":
            continue
        try:
            occurrence = _occurrence(component, zone)
        except KeyError, TypeError, ValueError, AttributeError:
            continue
        if occurrence.starts_on <= end and (occurrence.ends_on or occurrence.starts_on) >= start:
            found.append(occurrence)
    return sorted(
        found,
        key=lambda o: (o.starts_on, o.start_time is not None, o.start_time or dt.time(), o.uid),
    )


def _occurrence(event: icalendar.Event, zone: dt.tzinfo) -> Occurrence:
    start = event["DTSTART"].dt
    end = event["DTEND"].dt if "DTEND" in event else None
    duration = event["DURATION"].dt if "DURATION" in event else None
    if isinstance(start, dt.datetime):
        when = _timed(start, end, duration, zone)
    else:
        when = _all_day(start, end, duration)
    recurrence = event["RECURRENCE-ID"].dt if "RECURRENCE-ID" in event else start
    return Occurrence(
        uid=f"{event.get('UID', '')}/{recurrence.isoformat()}",
        title=_text(event, "SUMMARY", TITLE_LENGTH) or UNTITLED,
        location=_text(event, "LOCATION", LOCATION_LENGTH),
        notes=_text(event, "DESCRIPTION", NOTES_LENGTH),
        **when,
    )


def _text(event: icalendar.Event, key: str, length: int) -> str:
    return str(event.get(key, "")).strip()[:length]


def _all_day(
    start: dt.date, end: dt.date | dt.datetime | None, duration: dt.timedelta | None
) -> dict[str, object]:
    if isinstance(end, dt.datetime):
        end = end.date()
    if end is None:
        end = start + (duration if duration is not None else dt.timedelta(days=1))
    # The end date is exclusive: the event's last day is the one before.
    last = end - dt.timedelta(days=1)
    return {
        "starts_on": start,
        "ends_on": last if last > start else None,
        "start_time": None,
        "end_time": None,
    }


def _timed(
    start: dt.datetime,
    end: dt.date | dt.datetime | None,
    duration: dt.timedelta | None,
    zone: dt.tzinfo,
) -> dict[str, object]:
    begins = _local(start, zone)
    if isinstance(end, dt.datetime):
        ends: dt.datetime | None = _local(end, zone)
    elif duration is not None:
        # Exact time: an hour across a clock change is still an hour.
        ends = (begins.astimezone(dt.UTC) + duration).astimezone(zone)
    else:
        ends = None
    if ends is None or ends <= begins:
        return {
            "starts_on": begins.date(),
            "ends_on": None,
            "start_time": _clock(begins),
            "end_time": None,
        }
    last = ends.date()
    if ends.time() == dt.time() and last > begins.date():
        # Ending at midnight, its last day is the one before.
        last -= dt.timedelta(days=1)
    return {
        "starts_on": begins.date(),
        "ends_on": last if last > begins.date() else None,
        "start_time": _clock(begins),
        "end_time": _clock(ends),
    }


def _local(moment: dt.datetime, zone: dt.tzinfo) -> dt.datetime:
    """`moment` in `zone`; one without a zone is already the person's local time."""
    if moment.tzinfo is None:
        return moment.replace(tzinfo=zone)
    return moment.astimezone(zone)


def _clock(moment: dt.datetime) -> dt.time:
    return moment.time().replace(second=0, microsecond=0)
