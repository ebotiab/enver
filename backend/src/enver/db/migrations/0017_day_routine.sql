-- The routine of a working day (issue 15, part 4): when the person gets up, eats each meal and
-- goes to bed, so that Hoy places the meals at their real hour. Only adds a column, empty ('{}')
-- for every existing profile: nothing that exists changes. A constant default does not rewrite
-- the table. The API checks its shape (`DayRoutine` in api/profile.py).
ALTER TABLE profiles
    ADD COLUMN day_routine JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(day_routine) = 'object');
