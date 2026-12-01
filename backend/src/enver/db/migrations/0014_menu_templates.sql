-- Templates of a week's menu (issue 8): "Semana A", "Semana B"… saved from a week and applied by
-- hand to another. Only adds two tables; nothing existing changes.

-- A template, named; the names are unique per account.
CREATE TABLE menu_templates (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX menu_templates_user_name_idx ON menu_templates (user_id, lower(name));

-- Its meals, by day of the week (0 Monday … 6 Sunday) and slot, as `meals` holds them, without
-- `prepared`: what is applied is always still to cook. Deleting a recipe keeps its name as the
-- meal's text (`api/meals.py`, `delete_recipe`), as it does for planned meals.
CREATE TABLE menu_template_meals (
    template_id BIGINT NOT NULL REFERENCES menu_templates (id) ON DELETE CASCADE,
    weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
    recipe_id BIGINT REFERENCES recipes (id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    servings NUMERIC(4, 1) NOT NULL DEFAULT 1 CHECK (servings > 0),
    note TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (template_id, weekday, slot)
);
CREATE INDEX menu_template_meals_recipe_idx ON menu_template_meals (recipe_id);
