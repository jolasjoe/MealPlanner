const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'mealplanner.db');

// Remove existing DB to start fresh with new schema
if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
    console.log('Removed old database.');
}

const db = new sqlite3.Database(dbPath);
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

        // Insert a default user profile
        db.run(`INSERT INTO user_profiles (
            username, household_size, conditions, diet_preference,
            excluded_regions, daily_calorie_target, daily_protein_min
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`, [
            'user1',
            2,
            JSON.stringify([]),
            'Non-Veg Mix',
            JSON.stringify([]),
            1800,
            60
        ], (err) => {
            if (err) {
                console.error('Error inserting default user:', err.message);
            } else {
                console.log('Default user profile created.');
            }
        });
    });
});

db.close();
