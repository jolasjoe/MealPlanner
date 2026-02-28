const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

// Same path as server (project/data)
const dataDir = process.env.MEALPLANNER_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
try { fs.chmodSync(dataDir, 0o755); } catch (_) {}
const dbPath = path.join(dataDir, 'mealplanner.db');

// Remove existing DB to start fresh with new schema
if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
    console.log('Removed old database.');
}

const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE);
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
const recipes = JSON.parse(fs.readFileSync(path.join(__dirname, 'recipes_seed.json'), 'utf-8'));

db.serialize(() => {
    // Run schema
    db.exec(schema, (err) => {
        if (err) {
            console.error('Error creating schema:', err.message);
            return;
        }
        console.log('Schema created successfully.');

        // Insert recipes
        const stmt = db.prepare(`INSERT INTO recipes (
            title, category, region_tag, is_fermented, soaking_hours, fermentation_hours,
            batter_yield_servings, glycemic_index, sodium_level, is_goitrogenic,
            is_pcos_friendly, is_cholesterol_friendly, is_gut_friendly,
            is_iron_rich, is_calcium_rich, is_low_calorie, is_magnesium_rich,
            protein_per_100g, fiber_per_100g, fat_per_100g, carbs_per_100g, calories_per_100g,
            diet_type, ingredients
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

        recipes.forEach(recipe => {
            stmt.run(
                recipe.title,
                recipe.category,
                recipe.region_tag,
                recipe.is_fermented ? 1 : 0,
                recipe.soaking_hours,
                recipe.fermentation_hours,
                recipe.batter_yield_servings,
                recipe.glycemic_index,
                recipe.sodium_level,
                recipe.is_goitrogenic ? 1 : 0,
                recipe.is_pcos_friendly ? 1 : 0,
                recipe.is_cholesterol_friendly ? 1 : 0,
                recipe.is_gut_friendly ? 1 : 0,
                recipe.is_iron_rich ? 1 : 0,
                recipe.is_calcium_rich ? 1 : 0,
                recipe.is_low_calorie ? 1 : 0,
                recipe.is_magnesium_rich ? 1 : 0,
                recipe.macros.protein,
                recipe.macros.fiber,
                recipe.macros.fat,
                recipe.macros.carbs,
                recipe.macros.calories,
                recipe.diet_type,
                JSON.stringify(recipe.ingredients)
            );
        });

        stmt.finalize();
        console.log(`${recipes.length} recipes inserted successfully.`);

        // No default user is created here.
        // Users register via the API, which stores username, password_hash,
        // and profile preferences in user_profiles.
    });
});

db.close();
