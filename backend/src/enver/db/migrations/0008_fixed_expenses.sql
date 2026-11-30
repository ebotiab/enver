-- Fixed expenses and subscriptions (api/plan.py): an amount that falls due every month, or once
-- a year in the month it started, from its first month until an optional last one. They are
-- shown as planned in the months they fall in and never count as spent: only movements do.
-- Only adds a table: nothing existing changes.
CREATE TABLE fixed_expenses (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    -- Deleting the category keeps the expense, without one.
    category_id BIGINT REFERENCES categories (id) ON DELETE SET NULL,
    frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'yearly')),
    -- The first day of its first month; a yearly one falls in this month of every year.
    start_month DATE NOT NULL CHECK (extract(day FROM start_month) = 1),
    -- The first day of the last month it can fall in; null while it goes on.
    end_month DATE CHECK (extract(day FROM end_month) = 1 AND end_month >= start_month),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX fixed_expenses_user_idx ON fixed_expenses (user_id);
