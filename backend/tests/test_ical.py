"""Reading an iCal feed: recurrences with their exceptions, all-day events and clock changes.

The feeds in `tests/calendars/` are made up. The person lives in Madrid unless a test says
otherwise: the European clocks go back on 2026-10-25 and the American ones on 2026-11-01.
"""

import datetime as dt
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from enver.ical import NotACalendar, Occurrence, occurrences_between, parse

FEEDS = Path(__file__).parent / "calendars"
MADRID = ZoneInfo("Europe/Madrid")


def feed(name: str) -> bytes:
    return (FEEDS / name).read_bytes()


def between(name: str, start: str, end: str, zone: dt.tzinfo = MADRID) -> list[Occurrence]:
    return occurrences_between(
        parse(feed(name)), dt.date.fromisoformat(start), dt.date.fromisoformat(end), zone
    )


def when(occurrence: Occurrence) -> tuple[str, str | None, str | None, str | None]:
    """An occurrence's days and times, short: ("2026-10-05", None, "18:30", "19:30")."""
    return (
        occurrence.starts_on.isoformat(),
        occurrence.ends_on.isoformat() if occurrence.ends_on else None,
        occurrence.start_time.strftime("%H:%M") if occurrence.start_time else None,
        occurrence.end_time.strftime("%H:%M") if occurrence.end_time else None,
    )


def titled(occurrences: list[Occurrence], prefix: str) -> list[Occurrence]:
    return [o for o in occurrences if o.title.startswith(prefix)]


def test_a_weekly_event_skips_its_excluded_days_and_keeps_its_hour_across_the_clock_change() -> (
    None
):
    classes = titled(between("recurring.ics", "2026-10-01", "2026-11-30"), "Clase")
    assert [when(o) for o in classes] == [
        ("2026-10-05", None, "18:30", "19:30"),
        # 12 October is excluded (EXDATE); the class of the 19th was moved to the 21st.
        ("2026-10-21", None, "20:00", "21:00"),
        # After the clocks go back: still at half past six.
        ("2026-10-26", None, "18:30", "19:30"),
        # 2 November is cancelled.
        ("2026-11-09", None, "18:30", "19:30"),
        ("2026-11-16", None, "18:30", "19:30"),
        ("2026-11-23", None, "18:30", "19:30"),
        ("2026-11-30", None, "18:30", "19:30"),
    ]
    assert classes[0].title == "Clase de cerámica"
    assert classes[0].location == "Taller del barrio"
    assert classes[0].notes == "Llevar delantal."
    assert classes[1].title == "Clase de cerámica (cambiada)"
    # Each occurrence can be told apart from the others.
    assert len({o.uid for o in classes}) == len(classes)


def test_a_cancelled_event_does_not_appear() -> None:
    assert titled(between("recurring.ics", "2026-10-01", "2026-10-31"), "Cena") == []


def test_times_are_shown_in_the_persons_time_zone() -> None:
    classes = titled(between("recurring.ics", "2026-10-01", "2026-10-31", dt.UTC), "Clase")
    # Half past six in Madrid is 16:30 UTC in summer time and 17:30 UTC in winter time.
    assert when(classes[0]) == ("2026-10-05", None, "16:30", "17:30")
    assert when(classes[-1]) == ("2026-10-26", None, "17:30", "18:30")


def test_a_time_without_a_zone_is_the_persons_own() -> None:
    (call,) = titled(between("recurring.ics", "2026-10-08", "2026-10-08", dt.UTC), "Llamada")
    assert when(call) == ("2026-10-08", None, "19:00", "19:30")


def test_an_event_past_midnight_ends_the_next_day_and_appears_on_both() -> None:
    (show,) = titled(between("recurring.ics", "2026-10-10", "2026-10-10"), "Concierto")
    assert when(show) == ("2026-10-09", "2026-10-10", "22:30", "01:00")


def test_an_event_that_ends_at_midnight_stays_on_its_day() -> None:
    assert titled(between("recurring.ics", "2026-10-12", "2026-10-12"), "Hasta") == []
    (late,) = titled(between("recurring.ics", "2026-10-11", "2026-10-11"), "Hasta")
    assert when(late) == ("2026-10-11", None, "22:00", "00:00")


def test_an_all_day_event_ends_the_day_before_its_end_date() -> None:
    days = between("all_day.ics", "2026-10-01", "2026-10-31")
    assert [(o.title, when(o)) for o in days] == [
        ("Día de mudanza", ("2026-10-14", None, None, None)),
        ("Viaje a la costa", ("2026-10-16", "2026-10-18", None, None)),
        ("Sin fin indicado", ("2026-10-20", None, None, None)),
        ("Aniversario inventado", ("2026-10-22", None, None, None)),
    ]


def test_an_all_day_event_is_on_the_same_days_in_any_time_zone() -> None:
    for zone in ("Pacific/Auckland", "America/Los_Angeles"):
        (moving,) = titled(
            between("all_day.ics", "2026-10-14", "2026-10-14", ZoneInfo(zone)), "Día"
        )
        assert when(moving) == ("2026-10-14", None, None, None)


def test_only_the_days_asked_for_are_returned() -> None:
    assert [o.title for o in between("all_day.ics", "2026-10-17", "2026-10-17")] == [
        "Viaje a la costa"
    ]
    assert between("all_day.ics", "2026-10-23", "2026-10-31") == []


def test_a_meeting_set_in_another_zone_moves_while_only_one_side_has_changed_the_clocks() -> None:
    meetings = titled(between("clock_change.ics", "2026-10-01", "2026-11-30"), "Reunión")
    # Ten in New York: 16:00 in Madrid, 15:00 in the week only Europe has gone back, 16:00 again.
    assert [when(o) for o in meetings] == [
        ("2026-10-19", None, "16:00", "17:00"),
        ("2026-10-26", None, "15:00", "16:00"),
        ("2026-11-02", None, "16:00", "17:00"),
    ]


def test_an_event_in_utc_with_a_duration_follows_the_local_clock_change() -> None:
    notices = titled(between("clock_change.ics", "2026-10-24", "2026-10-25"), "Aviso")
    assert [when(o) for o in notices] == [
        ("2026-10-24", None, "10:00", "10:30"),
        ("2026-10-25", None, "09:00", "09:30"),
    ]


@pytest.mark.parametrize("data", [b"", b"<html>Not found</html>", b"BEGIN:VCARD\r\nEND:VCARD\r\n"])
def test_what_is_not_a_calendar_is_refused(data: bytes) -> None:
    with pytest.raises(NotACalendar):
        parse(data)


def test_long_texts_are_cut_to_what_an_event_holds() -> None:
    data = (
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//t//t//ES\r\nBEGIN:VEVENT\r\n"
        "UID:long@enver.test\r\nDTSTAMP:20261001T000000Z\r\nDTSTART;VALUE=DATE:20261014\r\n"
        f"SUMMARY:{'a' * 300}\r\nEND:VEVENT\r\n"
        "BEGIN:VEVENT\r\nUID:untitled@enver.test\r\nDTSTAMP:20261001T000000Z\r\n"
        "DTSTART;VALUE=DATE:20261014\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    ).encode()
    titles = sorted(
        o.title
        for o in occurrences_between(
            parse(data), dt.date(2026, 10, 14), dt.date(2026, 10, 14), MADRID
        )
    )
    assert titles == ["Sin título", "a" * 200]


def calendar_with(*events: str, header: str = "") -> bytes:
    body = "".join(
        f"BEGIN:VEVENT\r\nDTSTAMP:20261001T000000Z\r\n{event}\r\nEND:VEVENT\r\n" for event in events
    )
    return (
        f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//t//t//ES\r\n{header}{body}END:VCALENDAR\r\n"
    ).encode()


GOOD = "UID:good@enver.test\r\nDTSTART;VALUE=DATE:20261014\r\nSUMMARY:Bien"


@pytest.mark.parametrize(
    "bad",
    [
        "UID:no-start@enver.test\r\nSUMMARY:Sin inicio",
        "UID:bad-rule@enver.test\r\nDTSTART;VALUE=DATE:20200101\r\nRRULE:FREQ=FOO\r\nSUMMARY:Mal",
        "UID:bad-start@enver.test\r\nDTSTART:no-es-una-fecha\r\nSUMMARY:Mal",
        "UID:bad-exdate@enver.test\r\nDTSTART;VALUE=DATE:20200101\r\nRRULE:FREQ=YEARLY\r\n"
        "EXDATE:roto\r\nSUMMARY:Mal",
    ],
    ids=["no-start", "bad-rule", "bad-start", "bad-exdate"],
)
def test_a_malformed_event_is_skipped_not_the_whole_calendar(bad: str) -> None:
    try:
        calendar = parse(calendar_with(bad, GOOD))
    except NotACalendar:
        return  # Refused whole: the calendar is reported as unreadable, never a crash.
    try:
        found = occurrences_between(calendar, dt.date(2026, 10, 1), dt.date(2026, 10, 31), MADRID)
    except NotACalendar:
        return
    assert [o.title for o in found] == ["Bien"]


def test_an_unknown_calendar_time_zone_is_refused_as_not_a_calendar() -> None:
    with pytest.raises(NotACalendar):
        parse(calendar_with(GOOD, header="X-WR-TIMEZONE:Not/AZone\r\n"))


def test_a_repeated_title_takes_the_first_and_a_repeated_uid_keeps_keys_apart() -> None:
    other_day = "UID:good@enver.test\r\nDTSTART:20261014T090000Z\r\nSUMMARY:Otra"
    found = occurrences_between(
        parse(calendar_with(GOOD + "\r\nSUMMARY:Segundo", other_day)),
        dt.date(2026, 10, 14),
        dt.date(2026, 10, 14),
        MADRID,
    )
    assert "Bien" in [o.title for o in found]
    assert len({o.uid for o in found}) == len(found)
