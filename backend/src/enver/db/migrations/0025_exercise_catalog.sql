-- An exercise of a routine can link to the exercise catalog (issue 93), by the catalog's id
-- (src/enver/exercises.py). Only adds: an optional column, empty in every exercise written
-- before, which stay unlinked until the person links them. The catalog is a file in the code,
-- not a table, so the API checks the id, not a foreign key.
ALTER TABLE routine_exercises ADD COLUMN catalog_id TEXT;
