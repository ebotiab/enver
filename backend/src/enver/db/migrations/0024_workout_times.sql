-- When a workout started and ended (issue 92): the guided workout knows both, and the log shows
-- them. Only adds: two optional columns, empty in every workout written before, and a check that
-- the end is never before the start (it holds for the existing rows, where both are NULL).
ALTER TABLE workouts
    ADD COLUMN started_at TIMESTAMPTZ,
    ADD COLUMN ended_at TIMESTAMPTZ,
    ADD CONSTRAINT workouts_ended_after_started CHECK (ended_at >= started_at);
