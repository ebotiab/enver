-- Tasks that repeat every week, month or year (issue 15, part 2). Only adds columns, all empty
-- on the existing rows: nothing that exists changes.
--
-- `repeat_day` is the day of the month a monthly or yearly task was set for, so that one of the
-- 31st that fell on 28 February comes back to the 31st in March. `previous_id` is the completed
-- task a generated one follows: unique, so completing a task twice (or from two devices at once)
-- brings only one next.
ALTER TABLE tasks
    ADD COLUMN repeat TEXT CHECK (repeat IN ('weekly', 'monthly', 'yearly')),
    ADD COLUMN repeat_day SMALLINT CHECK (repeat_day BETWEEN 1 AND 31),
    ADD COLUMN previous_id BIGINT REFERENCES tasks (id) ON DELETE SET NULL,
    ADD CONSTRAINT tasks_repeat_has_a_date CHECK (repeat IS NULL OR due_on IS NOT NULL),
    ADD CONSTRAINT tasks_repeat_has_a_day CHECK ((repeat IS NULL) = (repeat_day IS NULL));

CREATE UNIQUE INDEX tasks_previous_idx ON tasks (previous_id);
