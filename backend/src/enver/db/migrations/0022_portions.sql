-- Servings to size (issue 10). Only adds columns, with constant defaults that do not rewrite the
-- tables: every existing profile keeps a whole serving (1, what the app did until now) and no
-- sizing data, and every existing recipe has nothing to stretch it with. Nothing that exists
-- changes.
--
-- The data that sizes a serving, all optional, next to height (the weight is the last
-- measurement); and the personal factor that planning applies, which only the person changes.
ALTER TABLE profiles
    ADD COLUMN birth_year SMALLINT CHECK (birth_year BETWEEN 1900 AND 2100),
    ADD COLUMN sex TEXT CHECK (sex IN ('female', 'male')),
    ADD COLUMN activity_level TEXT
        CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
    -- One decimal, as a meal's servings (NUMERIC(4, 1)): what planning starts with is what is kept.
    ADD COLUMN portion_factor NUMERIC(2, 1) NOT NULL DEFAULT 1
        CHECK (portion_factor BETWEEN 0.2 AND 3);

-- How to stretch a recipe when it falls short, with what is usually at home: a list of
-- {name, quantity, unit} for one more serving. Never bought, never taken from the pantry. The API
-- checks its shape and refuses blank names (`Ingredient` in api/meals.py).
ALTER TABLE recipes
    ADD COLUMN stretch JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stretch) = 'array');
