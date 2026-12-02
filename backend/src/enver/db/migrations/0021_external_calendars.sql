-- External calendars (issue 4, api/calendars.py): someone's other calendars (Google Calendar and
-- the like), read through their private iCal address and shown in the agenda next to their own
-- events, never copied into it. The address is a secret of its owner: it lives only in their row,
-- and the API never returns it once saved. Only adds a table: nothing existing changes.
CREATE TABLE external_calendars (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    url TEXT NOT NULL CHECK (char_length(url) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX external_calendars_user_idx ON external_calendars (user_id);
