-- Enver's own schema: profile, agenda, training, meals and finance.
--
-- Every row belongs to one user. Tables either carry `user_id` or hang from a parent that does
-- (routine_exercises, recipe_ingredients, habit_checks, account_values), and every query filters
-- by it: nothing personal lives in the code, and one database can serve several people.
-- Money is stored in cents (BIGINT), never as floating point.

DROP TABLE messages;

-- Settings of one person. Created the first time the user is seen (profile.py).
CREATE TABLE profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    display_name TEXT NOT NULL DEFAULT '',
    -- IANA name ("Europe/Madrid"). NULL until the visor reports the browser's; then "today" is
    -- computed in it.
    timezone TEXT,
    currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$'),
    height_cm NUMERIC(5, 1) CHECK (height_cm > 0),
    target_weight_kg NUMERIC(5, 2) CHECK (target_weight_kg > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Agenda -----------------------------------------------------------------------------------

CREATE TABLE tasks (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (title <> ''),
    notes TEXT NOT NULL DEFAULT '',
    due_on DATE,
    done_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX tasks_user_idx ON tasks (user_id, done_at, due_on);

-- Plans and appointments. All-day when start_time is NULL; several days when ends_on is set.
CREATE TABLE events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (title <> ''),
    starts_on DATE NOT NULL,
    ends_on DATE CHECK (ends_on >= starts_on),
    start_time TIME,
    end_time TIME,
    location TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (end_time IS NULL OR start_time IS NOT NULL)
);
CREATE INDEX events_user_day_idx ON events (user_id, starts_on);

-- Things to do every day, ticked per day.
CREATE TABLE habits (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    position INTEGER NOT NULL DEFAULT 0,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX habits_user_idx ON habits (user_id);

CREATE TABLE habit_checks (
    habit_id BIGINT NOT NULL REFERENCES habits (id) ON DELETE CASCADE,
    day DATE NOT NULL,
    PRIMARY KEY (habit_id, day)
);

-- Training ---------------------------------------------------------------------------------

-- A routine is a named list of exercises planned on some weekdays (ISO: 1 Monday … 7 Sunday).
-- Routines are independent: pausing one (an injury, a physio's advice) never touches the others.
CREATE TABLE routines (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    notes TEXT NOT NULL DEFAULT '',
    weekdays SMALLINT[] NOT NULL DEFAULT '{}' CHECK (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[]),
    target_minutes INTEGER CHECK (target_minutes > 0),
    paused BOOLEAN NOT NULL DEFAULT false,
    pause_note TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX routines_user_idx ON routines (user_id);

CREATE TABLE routine_exercises (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    routine_id BIGINT NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL CHECK (name <> ''),
    sets INTEGER CHECK (sets > 0),
    -- Free text: "10-12", "30 s", "al fallo".
    reps TEXT NOT NULL DEFAULT '',
    load TEXT NOT NULL DEFAULT '',
    rest_seconds INTEGER CHECK (rest_seconds >= 0),
    notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX routine_exercises_routine_idx ON routine_exercises (routine_id, position);

-- What was actually done. A workout keeps its title when its routine is later deleted.
CREATE TABLE workouts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    routine_id BIGINT REFERENCES routines (id) ON DELETE SET NULL,
    day DATE NOT NULL,
    title TEXT NOT NULL CHECK (title <> ''),
    status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'adapted', 'skipped')),
    minutes INTEGER CHECK (minutes >= 0),
    effort SMALLINT CHECK (effort BETWEEN 1 AND 10),
    pain SMALLINT CHECK (pain BETWEEN 0 AND 10),
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX workouts_user_day_idx ON workouts (user_id, day);

CREATE TABLE body_measurements (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day DATE NOT NULL,
    weight_kg NUMERIC(5, 2) CHECK (weight_kg > 0),
    waist_cm NUMERIC(5, 1) CHECK (waist_cm > 0),
    note TEXT NOT NULL DEFAULT '',
    UNIQUE (user_id, day),
    CHECK (weight_kg IS NOT NULL OR waist_cm IS NOT NULL)
);

-- Meals ------------------------------------------------------------------------------------

CREATE TABLE recipes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    meal_types TEXT[] NOT NULL DEFAULT '{}'
        CHECK (meal_types <@ ARRAY['breakfast', 'lunch', 'dinner', 'snack']),
    minutes INTEGER CHECK (minutes > 0),
    -- One step per line.
    steps TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX recipes_user_idx ON recipes (user_id);

-- Quantities are for one serving. NULL quantity: "to taste", listed without an amount.
CREATE TABLE recipe_ingredients (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recipe_id BIGINT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL CHECK (name <> ''),
    quantity NUMERIC(10, 2) CHECK (quantity > 0),
    unit TEXT NOT NULL DEFAULT ''
);
CREATE INDEX recipe_ingredients_recipe_idx ON recipe_ingredients (recipe_id, position);

-- The menu: one meal per day and slot, a recipe or free text ("Fuera", "Sobras").
-- `prepared` marks a portion that is already cooked: it adds nothing to the shopping list.
CREATE TABLE meals (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day DATE NOT NULL,
    slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
    recipe_id BIGINT REFERENCES recipes (id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    servings NUMERIC(4, 1) NOT NULL DEFAULT 1 CHECK (servings > 0),
    note TEXT NOT NULL DEFAULT '',
    prepared BOOLEAN NOT NULL DEFAULT false,
    UNIQUE (user_id, day, slot)
);

-- What is at home. NULL quantity: "some", which covers any amount the menu needs.
CREATE TABLE pantry_items (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    quantity NUMERIC(10, 2) CHECK (quantity >= 0),
    unit TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX pantry_items_user_name_idx ON pantry_items (user_id, lower(name), unit);

-- The shopping list of a week (its Monday) is computed from the menu and the pantry. Only what
-- the person adds is stored: ticks on computed lines (by key) and extra lines.
CREATE TABLE shopping_checks (
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    week_start DATE NOT NULL,
    item_key TEXT NOT NULL,
    PRIMARY KEY (user_id, week_start, item_key)
);

CREATE TABLE shopping_extras (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    week_start DATE NOT NULL,
    name TEXT NOT NULL CHECK (name <> ''),
    checked BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX shopping_extras_user_week_idx ON shopping_extras (user_id, week_start);

-- Finance ----------------------------------------------------------------------------------

-- Anything with a value: a bank account, a fund, a pension plan, a loan. A debt's value is
-- stored positive and subtracted from the net worth.
CREATE TABLE accounts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    institution TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'cash'
        CHECK (kind IN ('cash', 'investment', 'pension', 'crypto', 'property', 'debt', 'other')),
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX accounts_user_idx ON accounts (user_id);

-- A valuation per day, so the net worth has a history.
CREATE TABLE account_values (
    account_id BIGINT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    day DATE NOT NULL,
    value_cents BIGINT NOT NULL CHECK (value_cents >= 0),
    approximate BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (account_id, day)
);

CREATE TABLE categories (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    monthly_budget_cents BIGINT CHECK (monthly_budget_cents >= 0),
    position INTEGER NOT NULL DEFAULT 0,
    archived_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX categories_user_name_idx ON categories (user_id, lower(name));

-- Movements. The amount is always positive; `kind` gives it its meaning: only expenses (minus
-- refunds) count as spending, and investments, withdrawals and transfers move money without
-- spending it.
CREATE TABLE transactions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day DATE NOT NULL,
    description TEXT NOT NULL CHECK (description <> ''),
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    kind TEXT NOT NULL DEFAULT 'expense'
        CHECK (kind IN ('expense', 'income', 'refund', 'investment', 'withdrawal', 'transfer')),
    category_id BIGINT REFERENCES categories (id) ON DELETE SET NULL,
    account TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX transactions_user_day_idx ON transactions (user_id, day);
