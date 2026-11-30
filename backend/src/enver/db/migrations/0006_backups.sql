-- Automatic backups (backups.py): one row per encrypted copy of an account kept in the storage
-- the deployment configures. The copy itself lives in that storage; this is its index, so that
-- a person's copies are listed without listing the storage and are only ever reached through
-- their owner. Only adds a table: nothing existing changes.
CREATE TABLE backups (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Where the copy is in the storage, relative to ENVER_BACKUP_STORAGE.
    object_key TEXT NOT NULL UNIQUE,
    size_bytes BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX backups_user_created_idx ON backups (user_id, created_at DESC, id DESC);
