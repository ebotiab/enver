-- The living pantry (issue 11): when the person last went over what is at home.
-- Only adds a nullable column; nothing existing changes. Null: never reviewed.
ALTER TABLE profiles ADD COLUMN pantry_reviewed_at TIMESTAMPTZ;
