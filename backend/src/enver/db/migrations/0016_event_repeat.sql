-- Events that repeat every week, month or year, with occurrences moved or cancelled (issue 15,
-- part 3). Only adds: two empty columns on `events` and a new table; nothing existing changes.
--
-- A series is one row of `events`: its first occurrence is `starts_on`, and it repeats until
-- `repeat_until` (the last day an occurrence may start; none: forever). Times are local times
-- of day, so an occurrence keeps its hour when the clocks change.
ALTER TABLE events
    ADD COLUMN repeat TEXT CHECK (repeat IN ('weekly', 'monthly', 'yearly')),
    ADD COLUMN repeat_until DATE,
    ADD CONSTRAINT events_repeat_until CHECK (
        repeat_until IS NULL OR (repeat IS NOT NULL AND repeat_until >= starts_on)
    );

-- One occurrence of a series, changed: moved to other days or times, or cancelled. It is found
-- by the day it would have started on (`occurs_on`) and belongs to its event's user.
CREATE TABLE event_exceptions (
    event_id BIGINT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    occurs_on DATE NOT NULL,
    cancelled BOOLEAN NOT NULL DEFAULT false,
    starts_on DATE,
    ends_on DATE CHECK (ends_on >= starts_on),
    start_time TIME,
    end_time TIME,
    PRIMARY KEY (event_id, occurs_on),
    CHECK (cancelled OR starts_on IS NOT NULL)
);
