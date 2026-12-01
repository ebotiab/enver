-- Habits due only on some weekdays (issue 14). Only adds a column: the existing habits take every
-- day, which is what they meant until now. ISO weekdays, 1 Monday … 7 Sunday, at least one.
ALTER TABLE habits
    ADD COLUMN weekdays SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}'
        CHECK (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[] AND cardinality(weekdays) > 0);
