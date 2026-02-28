CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT,                   -- 'Tiffin', 'Lunch', 'Dinner', 'Side', 'Snack'
    region_tag TEXT,                 -- 'Tamil Nadu', 'Chettinad', 'Udupi', 'Malabar', 'Andhra', 'Kodagu', 'Mangalorean'
    is_fermented BOOLEAN,
    soaking_hours INTEGER,
    fermentation_hours INTEGER,
    batter_yield_servings INTEGER,   -- How many servings one batch of batter yields (for lifecycle mgmt)
    glycemic_index TEXT,             -- 'Low', 'Medium', 'High'
    sodium_level TEXT,               -- 'Low', 'Medium', 'High'
    is_goitrogenic BOOLEAN,          -- Thyroid: avoid raw cruciferous
    is_pcos_friendly BOOLEAN,
    is_cholesterol_friendly BOOLEAN, -- Safe for high cholesterol
    is_gut_friendly BOOLEAN,         -- Safe for IBS / bloating
    is_iron_rich BOOLEAN,            -- Helpful for anemia
    is_calcium_rich BOOLEAN,         -- Helpful for calcium deficiency
    is_low_calorie BOOLEAN,          -- Helpful for obesity / high body fat
    is_magnesium_rich BOOLEAN,       -- Helpful for stress / poor sleep
    protein_per_100g REAL,
    fiber_per_100g REAL,
    fat_per_100g REAL,
    carbs_per_100g REAL,
    calories_per_100g REAL,
    diet_type TEXT,                   -- 'Veg', 'Egg', 'Non-Veg'
    ingredients TEXT                  -- JSON array of ingredient names
);

CREATE TABLE IF NOT EXISTS user_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    household_size INTEGER DEFAULT 2,                -- Number of people to plan for
    conditions TEXT,                                 -- JSON array: ['pcos', 'diabetes', 'obesity', ...]
    diet_preference TEXT,                            -- 'Veg', 'Egg', 'Non-Veg Mix'
    excluded_regions TEXT DEFAULT '[]',              -- JSON array: ['Udupi', 'Kodagu'] (empty = all included)
    daily_calorie_target INTEGER,
    daily_protein_min INTEGER,
    calendar_feed_token TEXT                         -- Per-user secret token for .ics feed
);

CREATE TABLE IF NOT EXISTS meal_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    plan_date DATE,
    plan_week_start DATE,             -- Monday of the week this plan belongs to
    meal_slot TEXT,                   -- 'Breakfast', 'Lunch', 'Snack', 'Dinner'
    recipe_id INTEGER,
    servings INTEGER DEFAULT 2,      -- Scaled by household_size
    is_confirmed BOOLEAN DEFAULT 0,  -- 0 = draft (editable), 1 = confirmed by user
    FOREIGN KEY(user_id) REFERENCES user_profiles(id),
    FOREIGN KEY(recipe_id) REFERENCES recipes(id)
);

CREATE TABLE IF NOT EXISTS batter_tracking (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    recipe_id INTEGER,               -- The fermented recipe that initiated the batter
    soak_date DATE,
    grind_date DATE,
    ready_date DATE,
    sour_date DATE,                  -- When batter becomes sour (good for Paniyaram/Uttapam)
    servings_remaining INTEGER,      -- Track leftover batter across days
    status TEXT DEFAULT 'pending',   -- 'pending', 'soaking', 'grinding', 'fermenting', 'ready', 'sour', 'used'
    FOREIGN KEY(user_id) REFERENCES user_profiles(id),
    FOREIGN KEY(recipe_id) REFERENCES recipes(id)
);

CREATE TABLE IF NOT EXISTS prep_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    plan_date DATE,
    task_time TEXT,                   -- '08:00 AM', '08:00 PM'
    description TEXT,
    related_recipe_id INTEGER,
    batter_tracking_id INTEGER,      -- Links to batter lifecycle if applicable
    FOREIGN KEY(user_id) REFERENCES user_profiles(id),
    FOREIGN KEY(related_recipe_id) REFERENCES recipes(id),
    FOREIGN KEY(batter_tracking_id) REFERENCES batter_tracking(id)
);
