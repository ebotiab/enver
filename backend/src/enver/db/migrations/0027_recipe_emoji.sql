-- A recipe's emoji (issue 163): the drawing shown next to its name. Only adds a column, with a
-- constant default that does not rewrite the table: every existing recipe gets none ('') and
-- nothing else of it changes. Empty means "none saved": the visor then picks one from the name.
--
-- The API checks that it is exactly one emoji (`enver.emoji`); the database only refuses a text
-- longer than any emoji.
ALTER TABLE recipes
    ADD COLUMN emoji TEXT NOT NULL DEFAULT '' CHECK (char_length(emoji) <= 16);
