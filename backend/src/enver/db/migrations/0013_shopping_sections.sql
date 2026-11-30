-- Sections of the supermarket (issue 51): the shopping list grouped in the order of one's route.
-- Only adds: two tables and a column with a constant default; nothing existing changes.

-- The sections, in the order of the route (`position`). The names are unique per account.
CREATE TABLE shopping_sections (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shopping_sections_user_name_idx ON shopping_sections (user_id, lower(name));

-- Which section a thing goes in, remembered by its name (`shopping.name_key`: lower case, single
-- spaces), so it holds for every recipe, week and thing added by hand. Deleting a section
-- forgets what was in it: those things go back to no section.
CREATE TABLE shopping_assignments (
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name_key TEXT NOT NULL CHECK (char_length(name_key) BETWEEN 1 AND 200),
    section_id BIGINT NOT NULL REFERENCES shopping_sections (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, name_key)
);
CREATE INDEX shopping_assignments_section_idx ON shopping_assignments (section_id);

-- Whether the account has been given the default sections (`defaults.py`): once, the first time
-- its list is opened, so that deleting them all does not bring them back.
ALTER TABLE profiles ADD COLUMN shopping_sections_given BOOLEAN NOT NULL DEFAULT false;
