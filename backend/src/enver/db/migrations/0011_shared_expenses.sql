-- Shared expenses (issue 13): an expense split in equal parts between `split_count` people, of
-- which only one's own share counts as spending. The movement keeps its whole amount. The module
-- is off until the person turns it on in their profile.
--
-- Only adds columns: every existing movement stays unshared and every profile has it off. The
-- generated column rewrites `transactions` once while it is added (a short lock on a small table).
ALTER TABLE profiles ADD COLUMN shared_expenses BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE transactions
    -- NULL: not shared. Otherwise how many people share it, oneself included.
    ADD COLUMN split_count SMALLINT CHECK (split_count BETWEEN 2 AND 20),
    -- Who paid the whole amount: oneself (the others owe their shares) or someone else (one owes
    -- one's own share).
    ADD COLUMN paid_by_me BOOLEAN NOT NULL DEFAULT true,
    -- The shares have been paid back: nothing is pending.
    ADD COLUMN settled BOOLEAN NOT NULL DEFAULT false,
    ADD CONSTRAINT transactions_only_expenses_are_shared
        CHECK (split_count IS NULL OR kind = 'expense'),
    -- What counts as one's own: the whole amount, or one's share rounded to the cent.
    ADD COLUMN own_amount_cents BIGINT GENERATED ALWAYS AS (
        CASE WHEN split_count IS NULL THEN amount_cents
             ELSE (amount_cents * 2 + split_count) / (2 * split_count) END
    ) STORED;
