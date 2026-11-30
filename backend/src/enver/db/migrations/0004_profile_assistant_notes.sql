-- Free text the person writes for the assistants that act on their account through the API:
-- how they eat, how they train, what not to assume. Adding a column with a constant default
-- leaves every existing row as it was, with an empty text.
ALTER TABLE profiles
    ADD COLUMN assistant_notes TEXT NOT NULL DEFAULT ''
    CHECK (char_length(assistant_notes) <= 8000);
