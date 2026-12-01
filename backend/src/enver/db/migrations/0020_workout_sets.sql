-- The sets done in a workout (issue 6): per exercise, the reps and the load of each set, so that
-- a routine can show the last session of each exercise and how its load moved. Only adds.
--
-- A set hangs from its workout (which carries `user_id`) and goes with it when it is deleted. It
-- names its exercise instead of pointing to a row of `routine_exercises`: a routine's exercises
-- are replaced whole when it is edited, and a workout outlives its routine. An exercise's
-- history is followed by its name (ignoring case and spaces), across routines.
CREATE TABLE workout_sets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workout_id BIGINT NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    exercise TEXT NOT NULL CHECK (exercise <> ''),
    -- NULL: not counted (a hold, a set by time).
    reps INTEGER CHECK (reps >= 0),
    -- NULL: no load (body weight, a band).
    load_kg NUMERIC(6, 2) CHECK (load_kg >= 0)
);
CREATE INDEX workout_sets_workout_idx ON workout_sets (workout_id, position);
