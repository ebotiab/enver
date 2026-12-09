-- One guided workout saved once (issue 106): the visor makes a key when the workout starts and
-- sends it with every attempt to save it, and the server keeps one workout per person and key.
-- Only adds: an optional column, empty in every workout written before (and in those logged by
-- hand), and a unique index that only covers the rows that have a key, so no existing row can
-- collide with it or stop it from being created.
ALTER TABLE workouts ADD COLUMN client_key UUID;

CREATE UNIQUE INDEX workouts_user_client_key ON workouts (user_id, client_key)
    WHERE client_key IS NOT NULL;
