-- Training guidelines (issue 7, api/guidelines.py): what someone was told to keep in mind while
-- training (a physio's advice, a temporary restriction), from a day and until another or until
-- further notice (no end). Only adds tables: nothing existing changes.
CREATE TABLE guidelines (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    body TEXT NOT NULL DEFAULT '',
    starts_on DATE NOT NULL,
    ends_on DATE CHECK (ends_on >= starts_on),
    -- Whether it was written about some routines: one whose routines were all deleted stays
    -- about them, and never becomes about training in general.
    for_routines BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX guidelines_user_idx ON guidelines (user_id);

-- The routines a guideline is about; none (and not `for_routines`): training in general. It only
-- applies to these: a restriction on one routine never reaches the others. Deleting a routine keeps the
-- guideline, without it (and still `for_routines`).
CREATE TABLE guideline_routines (
    guideline_id BIGINT NOT NULL REFERENCES guidelines (id) ON DELETE CASCADE,
    routine_id BIGINT NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
    PRIMARY KEY (guideline_id, routine_id)
);
CREATE INDEX guideline_routines_routine_idx ON guideline_routines (routine_id);
