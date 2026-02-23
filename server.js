const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const whatsapp = require('./whatsapp');
const reminder = require('./reminder');

const app = express();
const db = new sqlite3.Database(path.join(__dirname, 'mealplanner.db'));

// WhatsApp client is now manually started via /api/whatsapp/connect
// whatsapp.initialize();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Helper to promisify db calls
const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
});
const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});
const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
    db.run(sql, params, function (err) { err ? reject(err) : resolve(this); });
});

// GET /api/recipes — all recipes
app.get('/api/recipes', async (req, res) => {
    const recipes = await dbAll('SELECT * FROM recipes');
    res.json(recipes);
});

// POST /api/generate-plan — generate a 7-day plan
app.post('/api/generate-plan', async (req, res) => {
    const { householdSize, dietPreference, conditions, excludedRegions } = req.body;

    // Save profile
    await dbRun(
        `UPDATE user_profiles SET household_size=?, diet_preference=?, conditions=?, excluded_regions=? WHERE id=1`,
        [householdSize, dietPreference, JSON.stringify(conditions), JSON.stringify(excludedRegions)]
    );

    // Fetch all recipes
    let recipes = await dbAll('SELECT * FROM recipes');

    // Filter by diet
    if (dietPreference === 'Veg') {
        recipes = recipes.filter(r => r.diet_type === 'Veg');
    } else if (dietPreference === 'Egg') {
        recipes = recipes.filter(r => r.diet_type === 'Veg' || r.diet_type === 'Egg');
    }

    // Filter by excluded regions
    if (excludedRegions.length > 0) {
        recipes = recipes.filter(r => !excludedRegions.includes(r.region_tag));
    }

    // Apply health-condition filters (Top 10 India: diabetes, hypertension, thyroid, obesity-metabolic, cardiovascular, PCOS, NAFLD, anemia, CKD, dyslipidemia)
    if (conditions.includes('diabetes')) {
        recipes = recipes.filter(r => r.glycemic_index === 'Low');
    }
    if (conditions.includes('hypertension')) {
        recipes = recipes.filter(r => r.sodium_level !== 'High');
    }
    if (conditions.includes('thyroid')) {
        recipes = recipes.filter(r => !r.is_goitrogenic);
    }
    if (conditions.includes('obesity-metabolic')) {
        recipes = recipes.filter(r => r.is_low_calorie);
    }
    if (conditions.includes('cardiovascular')) {
        recipes = recipes.filter(r => r.is_cholesterol_friendly);
    }
    if (conditions.includes('pcos')) {
        recipes = recipes.filter(r => r.is_pcos_friendly);
    }
    if (conditions.includes('nafld')) {
        recipes = recipes.filter(r => r.glycemic_index === 'Low' && r.is_low_calorie);
    }
    if (conditions.includes('anemia')) {
        recipes.sort((a, b) => (b.is_iron_rich ? 1 : 0) - (a.is_iron_rich ? 1 : 0));
    }
    if (conditions.includes('ckd')) {
        recipes = recipes.filter(r => r.sodium_level !== 'High');
    }
    if (conditions.includes('dyslipidemia')) {
        recipes = recipes.filter(r => r.is_cholesterol_friendly);
    }

    // Categorize
    const tiffins = recipes.filter(r => r.category === 'Tiffin');
    const lunches = recipes.filter(r => r.category === 'Lunch');
    const dinners = recipes.filter(r => r.category === 'Dinner' || r.category === 'Side');
    const snacks = recipes.filter(r => r.category === 'Snack' || r.category === 'Side');

    // Utility: pick random from array, avoiding recent picks
    const usedIds = new Set();
    function pickRandom(arr, avoidRepeat = true) {
        if (arr.length === 0) return null;
        let available = avoidRepeat ? arr.filter(r => !usedIds.has(r.id)) : arr;
        if (available.length === 0) {
            usedIds.clear();
            available = arr;
        }
        const pick = available[Math.floor(Math.random() * available.length)];
        usedIds.add(pick.id);
        return pick;
    }

    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const plan = [];
    let batterCarry = null; // batter lifecycle tracking

    for (let i = 0; i < days.length; i++) {
        const day = days[i];
        let breakfast, prepNote = null, batterStatus = null;

        // Batter Lifecycle: if we have leftover batter, use a leftover-batter recipe
        if (batterCarry) {
            const leftoverRecipe = tiffins.find(r => r.title.toLowerCase().includes('leftover') || r.title.toLowerCase().includes('paniyaram'));
            if (leftoverRecipe) {
                breakfast = leftoverRecipe;
                batterStatus = `Leftover batter from ${batterCarry.source}`;
            } else {
                breakfast = pickRandom(tiffins);
            }
            batterCarry = null;
        } else {
            breakfast = pickRandom(tiffins);
        }

        // Check if this breakfast is fermented → schedule batter for next day
        if (breakfast && breakfast.is_fermented && breakfast.batter_yield_servings && breakfast.batter_yield_servings > householdSize) {
            batterCarry = { source: breakfast.title, remaining: breakfast.batter_yield_servings - householdSize };
        }

        // If breakfast requires soaking, add prep note
        if (breakfast && (breakfast.soaking_hours > 0 || breakfast.fermentation_hours > 0)) {
            const prevDay = i > 0 ? days[i - 1] : 'Sunday (Prep Day)';
            prepNote = `Soak ingredients on ${prevDay} evening`;
        }

        const lunch = pickRandom(lunches);
        const dinner = pickRandom(dinners.length > 0 ? dinners : lunches); // fallback
        const snack = pickRandom(snacks);

        plan.push({
            day,
            meals: {
                breakfast: breakfast ? {
                    id: breakfast.id,
                    title: breakfast.title,
                    region: breakfast.region_tag,
                    diet: breakfast.diet_type,
                    gi: breakfast.glycemic_index,
                    protein: breakfast.protein_per_100g,
                    fiber: breakfast.fiber_per_100g,
                    calories: breakfast.calories_per_100g,
                    prepNote,
                    batterStatus
                } : null,
                lunch: lunch ? {
                    id: lunch.id,
                    title: lunch.title,
                    region: lunch.region_tag,
                    diet: lunch.diet_type,
                    gi: lunch.glycemic_index,
                    protein: lunch.protein_per_100g,
                    fiber: lunch.fiber_per_100g,
                    calories: lunch.calories_per_100g
                } : null,
                dinner: dinner ? {
                    id: dinner.id,
                    title: dinner.title,
                    region: dinner.region_tag,
                    diet: dinner.diet_type,
                    gi: dinner.glycemic_index,
                    protein: dinner.protein_per_100g,
                    fiber: dinner.fiber_per_100g,
                    calories: dinner.calories_per_100g
                } : null
            },
            servings: householdSize
        });
    }

    res.json({ plan, profile: { householdSize, dietPreference, conditions, excludedRegions } });
});

// POST /api/swap-meal — get alternatives for a specific slot
app.post('/api/swap-meal', async (req, res) => {
    const { category, currentId, dietPreference, conditions, excludedRegions } = req.body;

    let catFilter = category;
    if (category === 'breakfast') catFilter = 'Tiffin';
    if (category === 'dinner') catFilter = 'Dinner';
    if (category === 'lunch') catFilter = 'Lunch';

    let recipes = await dbAll('SELECT * FROM recipes WHERE category = ? AND id != ?', [catFilter, currentId]);

    // Apply diet
    if (dietPreference === 'Veg') {
        recipes = recipes.filter(r => r.diet_type === 'Veg');
    } else if (dietPreference === 'Egg') {
        recipes = recipes.filter(r => r.diet_type === 'Veg' || r.diet_type === 'Egg');
    }

    // Apply region exclusions
    if (excludedRegions && excludedRegions.length > 0) {
        recipes = recipes.filter(r => !excludedRegions.includes(r.region_tag));
    }

    res.json(recipes.map(r => ({
        id: r.id,
        title: r.title,
        region: r.region_tag,
        diet: r.diet_type,
        gi: r.glycemic_index,
        protein: r.protein_per_100g,
        fiber: r.fiber_per_100g,
        calories: r.calories_per_100g
    })));
});

// ─── WhatsApp API ─────────────────────────────────────

// GET /api/whatsapp/status
app.get('/api/whatsapp/status', (req, res) => {
    res.json(whatsapp.getStatus());
});

// POST /api/whatsapp/connect — start QR code connection
app.post('/api/whatsapp/connect', (req, res) => {
    whatsapp.startConnection();
    res.json({ success: true });
});

// POST /api/whatsapp/reset — full reset: destroy client + wipe sessions
app.post('/api/whatsapp/reset', async (req, res) => {
    try {
        await whatsapp.fullReset();
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/whatsapp/chats
app.get('/api/whatsapp/chats', async (req, res) => {
    try {
        const chats = await whatsapp.getChats();
        res.json({ success: true, chats });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/whatsapp/test-reminders
app.post('/api/whatsapp/test-reminders', async (req, res) => {
    const { chatId, plan, householdSize } = req.body;
    if (!chatId) return res.status(400).json({ error: 'Chat ID is required.' });

    const waStatus = whatsapp.getStatus();
    if (!waStatus.ready) return res.status(503).json({ error: 'WhatsApp is not connected.' });
    if (!plan || plan.length === 0) return res.status(400).json({ error: 'No meal plan provided.' });

    try {
        const results = await reminder.startTestMode(chatId, plan, householdSize || 2);
        res.json({
            success: true,
            messagesSent: results.sent,
            errors: results.errors,
            summary: `Sent ${results.sent} messages over ~${plan.length * 1.5} seconds (1 sec = 1 day)`
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`\n🌿 Meal Planner running at http://localhost:${PORT}\n`);
});
