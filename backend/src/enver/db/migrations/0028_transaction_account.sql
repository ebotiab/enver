-- Movements linked to an account (issue 173, part 3): which of the person's accounts a movement
-- went through, chosen once for a whole imported file. It is what lets an account say up to
-- which day its movements were imported.
--
-- Only adds: a nullable column without a default (no rewrite of the table), so every existing
-- movement stays as it is, linked to none. The free text `account` stays too. Deleting an
-- account leaves its movements, unlinked.
ALTER TABLE transactions
    ADD COLUMN account_id BIGINT REFERENCES accounts (id) ON DELETE SET NULL;

-- For "imported up to" per account, and for unlinking when an account is deleted.
CREATE INDEX transactions_account_idx ON transactions (account_id, day)
    WHERE account_id IS NOT NULL;
