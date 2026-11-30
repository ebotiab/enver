-- The flat's list (issue 13, part of the shared-expenses module): things to do, to agree on or
-- done, each one personal or common. Only adds a table: nothing existing changes.
CREATE TABLE flat_items (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'to_agree', 'done')),
    -- Whose it is: one's own (`personal`) or everyone's in the flat (`common`).
    scope TEXT NOT NULL DEFAULT 'common' CHECK (scope IN ('personal', 'common')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX flat_items_user_idx ON flat_items (user_id);
