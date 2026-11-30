-- Context notes (api/notes.py): longer texts the person keeps for the assistants that act on
-- their account, one per subject, found by a short stable name (the slug). Only adds a table:
-- nothing existing changes.
CREATE TABLE context_notes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 100000),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, slug)
);
