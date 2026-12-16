-- Income categories (issue 173, part 4): a category is of spending, as all were, or of income
-- (a salary, interest…), so that a year can say where the money comes from.
--
-- Only adds. The column has a constant default, which PostgreSQL stores without rewriting the
-- table: every existing category stays a spending one, and no movement changes.
ALTER TABLE categories
    ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense' CHECK (kind IN ('expense', 'income'));

-- The accounts that already have their categories get the income ones a new account starts
-- with (defaults.py). A name already taken there is left as it is.
INSERT INTO categories (user_id, name, kind, position)
SELECT p.user_id, given.name, 'income', given.position
FROM profiles p
CROSS JOIN (VALUES ('Nómina', 0), ('Intereses', 1), ('Otros ingresos', 2)) AS given (name, position)
ON CONFLICT DO NOTHING;
