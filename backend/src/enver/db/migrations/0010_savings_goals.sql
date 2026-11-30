-- Savings goals (api/goals.py): an amount to have by a date. What is saved comes from an
-- account's latest valuation when the goal has one, and otherwise from `saved_cents`, noted by
-- hand. Only adds a table: nothing existing changes.
CREATE TABLE savings_goals (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    target_cents BIGINT NOT NULL CHECK (target_cents > 0),
    target_day DATE NOT NULL,
    -- Deleting the account keeps the goal, with what was noted by hand.
    account_id BIGINT REFERENCES accounts (id) ON DELETE SET NULL,
    saved_cents BIGINT NOT NULL DEFAULT 0 CHECK (saved_cents >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX savings_goals_user_idx ON savings_goals (user_id);
