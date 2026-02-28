const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const whatsapp = require('./whatsapp');
const reminder = require('./reminder');

// Data dir in project so it's writable when you run npm start from project root.
// Override with MEALPLANNER_DATA_DIR if you need a different path.
const dataDir = process.env.MEALPLANNER_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
try { fs.chmodSync(dataDir, 0o755); } catch (_) {}

const dbPath = path.join(dataDir, 'mealplanner.db');
if (fs.existsSync(dbPath)) {
    try { fs.chmodSync(dbPath, 0o664); } catch (_) {}
}
const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE);

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Sessions in memory so we don't need a second SQLite file (avoids SQLITE_READONLY on session store).
// You stay logged in until the server restarts. Set MEALPLANNER_USE_SQLITE_SESSIONS=1 to use SQLite sessions.
const sessionStore = process.env.MEALPLANNER_USE_SQLITE_SESSIONS === '1'
    ? new (require('connect-sqlite3')(session))({
        db: 'sessions.db',
        dir: dataDir,
        mode: sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE
    })
    : undefined;

app.use(session({
    store: sessionStore,
    secret: process.env.SESSION_SECRET || 'mealplanner-dev-secret-change-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 7 * 24 * 60 * 60 * 1000
    }
}));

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

// Require auth: 401 if no session
function requireAuth(req, res, next) {
    if (req.session && req.session.userId) return next();
    res.status(401).json({ error: 'Not authenticated' });
}

// ─── Auth ─────────────────────────────────────────────

// POST /api/auth/register
app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || typeof username !== 'string' || !password || typeof password !== 'string') {
        return res.status(400).json({ error: 'Username and password are required.' });
    }
    const u = username.trim();
    const p = password.trim();
    if (u.length < 2 || u.length > 64) return res.status(400).json({ error: 'Username must be 2–64 characters.' });
    if (p.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

    try {
        const hash = await bcrypt.hash(p, 10);
        await dbRun(
            'INSERT INTO user_profiles (username, password_hash, household_size, conditions, excluded_regions) VALUES (?, ?, 2, ?, ?)',
            [u, hash, JSON.stringify([]), '[]']
        );
        const row = await dbGet('SELECT id, username FROM user_profiles WHERE username = ?', [u]);
        req.session.userId = row.id;
        req.session.save((err) => {
            if (err) return res.status(500).json({ error: 'Session save failed.' });
            res.json({ user: { id: row.id, username: row.username } });
        });
    } catch (err) {
        if (err.message && err.message.includes('UNIQUE')) return res.status(409).json({ error: 'Username already exists.' });
        res.status(500).json({ error: err.message || 'Registration failed.' });
    }
});

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });

    const row = await dbGet('SELECT id, username, password_hash FROM user_profiles WHERE username = ?', [username.trim()]);
    if (!row) return res.status(401).json({ error: 'Invalid username or password.' });

    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid username or password.' });

    req.session.userId = row.id;
    req.session.save((err) => {
        if (err) return res.status(500).json({ error: 'Session save failed.' });
        res.json({ user: { id: row.id, username: row.username } });
    });
});

// POST /api/auth/logout
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => res.json({ success: true }));
});

// GET /api/auth/me
app.get('/api/auth/me', (req, res) => {
    if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Not authenticated' });
    dbGet('SELECT id, username FROM user_profiles WHERE id = ?', [req.session.userId])
        .then(row => {
            if (!row) return res.status(401).json({ error: 'Not authenticated' });
            res.json({ user: { id: row.id, username: row.username } });
        })
        .catch(() => res.status(500).json({ error: 'Server error' }));
});

// ─── Public: recipes ─────────────────────────────────

app.get('/api/recipes', async (req, res) => {
    const recipes = await dbAll('SELECT * FROM recipes');
    res.json(recipes);
});

// ─── Protected: generate plan (uses session user) ───────

app.post('/api/generate-plan', requireAuth, async (req, res) => {
    const userId = req.session.userId;
    const { householdSize, dietPreference, conditions, excludedRegions } = req.body;

    await dbRun(
        `UPDATE user_profiles SET household_size=?, diet_preference=?, conditions=?, excluded_regions=? WHERE id=?`,
        [householdSize, dietPreference, JSON.stringify(conditions || []), JSON.stringify(excludedRegions || []), userId]
    );

    let recipes = await dbAll('SELECT * FROM recipes');
    const diet = dietPreference || 'Non-Veg Mix';
    const cond = Array.isArray(conditions) ? conditions : [];
    const excl = Array.isArray(excludedRegions) ? excludedRegions : [];

    if (diet === 'Veg') recipes = recipes.filter(r => r.diet_type === 'Veg');
    else if (diet === 'Egg') recipes = recipes.filter(r => r.diet_type === 'Veg' || r.diet_type === 'Egg');

    if (excl.length > 0) recipes = recipes.filter(r => !excl.includes(r.region_tag));

    if (cond.includes('diabetes')) recipes = recipes.filter(r => r.glycemic_index === 'Low');
    if (cond.includes('hypertension')) recipes = recipes.filter(r => r.sodium_level !== 'High');
    if (cond.includes('thyroid')) recipes = recipes.filter(r => !r.is_goitrogenic);
    if (cond.includes('obesity-metabolic')) recipes = recipes.filter(r => r.is_low_calorie);
    if (cond.includes('cardiovascular')) recipes = recipes.filter(r => r.is_cholesterol_friendly);
    if (cond.includes('pcos')) recipes = recipes.filter(r => r.is_pcos_friendly);
    if (cond.includes('nafld')) recipes = recipes.filter(r => r.glycemic_index === 'Low' && r.is_low_calorie);
    if (cond.includes('anemia')) recipes.sort((a, b) => (b.is_iron_rich ? 1 : 0) - (a.is_iron_rich ? 1 : 0));
    if (cond.includes('ckd')) recipes = recipes.filter(r => r.sodium_level !== 'High');
    if (cond.includes('dyslipidemia')) recipes = recipes.filter(r => r.is_cholesterol_friendly);

    const tiffins = recipes.filter(r => r.category === 'Tiffin');
    const lunches = recipes.filter(r => r.category === 'Lunch');
    const dinners = recipes.filter(r => r.category === 'Dinner' || r.category === 'Side');
    const snacks = recipes.filter(r => r.category === 'Snack' || r.category === 'Side');

    const usedIds = new Set();
    function pickRandom(arr, avoidRepeat = true) {
        if (arr.length === 0) return null;
        let available = avoidRepeat ? arr.filter(r => !usedIds.has(r.id)) : arr;
        if (available.length === 0) { usedIds.clear(); available = arr; }
        const pick = available[Math.floor(Math.random() * available.length)];
        usedIds.add(pick.id);
        return pick;
    }

    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const plan = [];
    let batterCarry = null;

    for (let i = 0; i < days.length; i++) {
        const day = days[i];
        let breakfast = batterCarry
            ? (tiffins.find(r => r.title.toLowerCase().includes('leftover') || r.title.toLowerCase().includes('paniyaram')) || pickRandom(tiffins))
            : pickRandom(tiffins);
        const batterStatus = batterCarry && breakfast ? `Leftover batter from ${batterCarry.source}` : null;
        if (batterCarry) batterCarry = null;
        if (breakfast && breakfast.is_fermented && breakfast.batter_yield_servings > householdSize) {
            batterCarry = { source: breakfast.title };
        }

        let prepNote = null;
        if (breakfast && (breakfast.soaking_hours > 0 || breakfast.fermentation_hours > 0)) {
            const prevDay = i > 0 ? days[i - 1] : 'Sunday (Prep Day)';
            prepNote = `Soak ingredients on ${prevDay} evening`;
        }

        const lunch = pickRandom(lunches);
        const dinner = pickRandom(dinners.length > 0 ? dinners : lunches);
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
                lunch: lunch ? { id: lunch.id, title: lunch.title, region: lunch.region_tag, diet: lunch.diet_type, gi: lunch.glycemic_index, protein: lunch.protein_per_100g, fiber: lunch.fiber_per_100g, calories: lunch.calories_per_100g } : null,
                dinner: dinner ? { id: dinner.id, title: dinner.title, region: dinner.region_tag, diet: dinner.diet_type, gi: dinner.glycemic_index, protein: dinner.protein_per_100g, fiber: dinner.fiber_per_100g, calories: dinner.calories_per_100g } : null
            },
            servings: householdSize
        });
    }

    res.json({ plan, profile: { householdSize, dietPreference: diet, conditions: cond, excludedRegions: excl } });
});

// POST /api/swap-meal — require auth
app.post('/api/swap-meal', requireAuth, async (req, res) => {
    const { category, currentId, dietPreference, conditions, excludedRegions } = req.body;
    let catFilter = category;
    if (category === 'breakfast') catFilter = 'Tiffin';
    if (category === 'dinner') catFilter = 'Dinner';
    if (category === 'lunch') catFilter = 'Lunch';

    let recipes = await dbAll('SELECT * FROM recipes WHERE category = ? AND id != ?', [catFilter, currentId]);
    if (dietPreference === 'Veg') recipes = recipes.filter(r => r.diet_type === 'Veg');
    else if (dietPreference === 'Egg') recipes = recipes.filter(r => r.diet_type === 'Veg' || r.diet_type === 'Egg');
    if (excludedRegions && excludedRegions.length > 0) recipes = recipes.filter(r => !excludedRegions.includes(r.region_tag));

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

// ─── Plan persistence ─────────────────────────────────

// POST /api/plans — save plan for a week (replace existing for that week)
app.post('/api/plans', requireAuth, async (req, res) => {
    const userId = req.session.userId;
    const { weekStart, plan, householdSize } = req.body;
    if (!weekStart || !plan || !Array.isArray(plan) || plan.length !== 7) {
        return res.status(400).json({ error: 'weekStart and plan (7 days) are required.' });
    }

    const monday = new Date(weekStart);
    if (isNaN(monday.getTime())) return res.status(400).json({ error: 'Invalid weekStart date.' });
    const weekStartStr = monday.toISOString().slice(0, 10);

    try {
        await dbRun('DELETE FROM meal_plans WHERE user_id = ? AND plan_week_start = ?', [userId, weekStartStr]);

        const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        const slots = ['breakfast', 'lunch', 'dinner'];

        for (let i = 0; i < 7; i++) {
            const d = new Date(monday);
            d.setDate(d.getDate() + i);
            const planDate = d.toISOString().slice(0, 10);
            const dayData = plan[i];
            if (!dayData || !dayData.meals) continue;

            for (const slot of slots) {
                const meal = dayData.meals[slot];
                if (!meal || !meal.id) continue;
                const slotName = slot.charAt(0).toUpperCase() + slot.slice(1);
                await dbRun(
                    `INSERT INTO meal_plans (user_id, plan_date, plan_week_start, meal_slot, recipe_id, servings, is_confirmed)
                     VALUES (?, ?, ?, ?, ?, ?, 1)`,
                    [userId, planDate, weekStartStr, slotName, meal.id, householdSize || 2]
                );
            }
        }
        res.json({ success: true, weekStart: weekStartStr });
    } catch (err) {
        res.status(500).json({ error: err.message || 'Failed to save plan.' });
    }
});

// GET /api/plans — list week starts that have a plan
app.get('/api/plans', requireAuth, async (req, res) => {
    const userId = req.session.userId;
    const rows = await dbAll(
        'SELECT DISTINCT plan_week_start FROM meal_plans WHERE user_id = ? ORDER BY plan_week_start DESC',
        [userId]
    );
    res.json({ weeks: rows.map(r => r.plan_week_start) });
});

// GET /api/plans/:weekStart — load one plan (same shape as generate-plan)
app.get('/api/plans/:weekStart', requireAuth, async (req, res) => {
    const userId = req.session.userId;
    const weekStart = req.params.weekStart;

    const rows = await dbAll(
        `SELECT mp.plan_date, mp.meal_slot, mp.recipe_id, mp.servings, r.title, r.region_tag, r.diet_type, r.glycemic_index,
         r.protein_per_100g, r.fiber_per_100g, r.calories_per_100g, r.is_fermented, r.soaking_hours, r.fermentation_hours, r.batter_yield_servings
         FROM meal_plans mp
         JOIN recipes r ON r.id = mp.recipe_id
         WHERE mp.user_id = ? AND mp.plan_week_start = ?
         ORDER BY mp.plan_date, mp.meal_slot`,
        [userId, weekStart]
    );

    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const plan = [];
    const monday = new Date(weekStart);

    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(d.getDate() + i);
        const planDate = d.toISOString().slice(0, 10);
        const dayRows = rows.filter(r => r.plan_date === planDate);

        const meals = { breakfast: null, lunch: null, dinner: null };
        let prepNote = null;
        let batterStatus = null;

        for (const r of dayRows) {
            const slot = r.meal_slot.toLowerCase();
            if (slot === 'breakfast' || slot === 'lunch' || slot === 'dinner') {
                meals[slot] = {
                    id: r.recipe_id,
                    title: r.title,
                    region: r.region_tag,
                    diet: r.diet_type,
                    gi: r.glycemic_index,
                    protein: r.protein_per_100g,
                    fiber: r.fiber_per_100g,
                    calories: r.calories_per_100g,
                    prepNote: r.is_fermented && (r.soaking_hours > 0 || r.fermentation_hours > 0)
                        ? `Soak ingredients on ${i > 0 ? days[i - 1] : 'Sunday'} evening`
                        : null,
                    batterStatus
                };
            }
        }

        plan.push({
            day: days[i],
            date: planDate,
            meals,
            servings: dayRows[0] ? dayRows[0].servings : 2
        });
    }

    res.json({ plan, weekStart });
});

// GET /api/plans/:weekStart/agenda — events with reminder labels (meals + prep, WhatsApp at 7:00 / 20:00)
app.get('/api/plans/:weekStart/agenda', requireAuth, async (req, res) => {
    const userId = req.session.userId;
    const weekStart = req.params.weekStart;

    const rows = await dbAll(
        `SELECT mp.plan_date, mp.meal_slot, mp.servings, r.title, r.is_fermented, r.soaking_hours, r.fermentation_hours
         FROM meal_plans mp JOIN recipes r ON r.id = mp.recipe_id
         WHERE mp.user_id = ? AND mp.plan_week_start = ?
         ORDER BY mp.plan_date, mp.meal_slot`,
        [userId, weekStart]
    );

    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const monday = new Date(weekStart);
    const events = [];

    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(d.getDate() + i);
        const planDate = d.toISOString().slice(0, 10);
        const dayRows = rows.filter(r => r.plan_date === planDate);

        // Morning reminder: "Today's menu" — WhatsApp at 7:00 AM
        events.push({
            date: planDate,
            time: '07:00',
            title: "Today's menu",
            type: 'reminder',
            reminder_label: 'WhatsApp at 7:00 AM'
        });

        for (const r of dayRows) {
            const slot = (r.meal_slot || '').toLowerCase();
            const label = r.meal_slot ? `${r.meal_slot}: ${r.title}` : r.title;
            events.push({
                date: planDate,
                time: slot === 'breakfast' ? '08:00' : slot === 'lunch' ? '12:00' : '19:00',
                title: label,
                type: 'meal'
            });
        }

        // Evening prep reminder (for next day's breakfast) — WhatsApp at 8:00 PM
        let nextDayRows = [];
        if (i < 6) {
            const nd = new Date(monday);
            nd.setDate(nd.getDate() + i + 1);
            const nextDayDateStr = nd.toISOString().slice(0, 10);
            nextDayRows = rows.filter(r => r.plan_date === nextDayDateStr);
        }
        const tomorrowBreakfast = nextDayRows.find(r => (r.meal_slot || '').toLowerCase() === 'breakfast');
        if (tomorrowBreakfast && tomorrowBreakfast.is_fermented && (tomorrowBreakfast.soaking_hours > 0 || tomorrowBreakfast.fermentation_hours > 0)) {
            events.push({
                date: planDate,
                time: '20:00',
                title: `Prep: Soak for tomorrow's ${tomorrowBreakfast.title}`,
                type: 'prep',
                reminder_label: 'WhatsApp at 8:00 PM'
            });
        }
    }

    res.json({ events });
});

// ─── .ics calendar feed (token-based, no session) ───────

function ensureCalendarToken(userId) {
    return dbGet('SELECT calendar_feed_token FROM user_profiles WHERE id = ?', [userId])
        .then(row => {
            if (row && row.calendar_feed_token) return row.calendar_feed_token;
            const token = crypto.randomBytes(32).toString('hex');
            return dbRun('UPDATE user_profiles SET calendar_feed_token = ? WHERE id = ?', [token, userId])
                .then(() => token);
        });
}

function escapeIcsText(s) {
    return (s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

app.get('/api/calendar/feed.ics', async (req, res) => {
    const token = req.query.token;
    if (!token) return res.status(401).set('Content-Type', 'text/plain').send('Missing token');

    const user = await dbGet('SELECT id FROM user_profiles WHERE calendar_feed_token = ?', [token]);
    if (!user) return res.status(404).set('Content-Type', 'text/plain').send('Invalid token');

    const rows = await dbAll(
        `SELECT mp.plan_date, mp.meal_slot, mp.servings, r.title
         FROM meal_plans mp JOIN recipes r ON r.id = mp.recipe_id
         WHERE mp.user_id = ?
         ORDER BY mp.plan_date, mp.meal_slot`,
        [user.id]
    );

    const now = new Date();
    const past = new Date(now);
    past.setDate(past.getDate() - 7);
    const future = new Date(now);
    future.setDate(future.getDate() + 28);
    const filtered = rows.filter(r => {
        const d = new Date(r.plan_date);
        return d >= past && d <= future;
    });

    let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//MealPlanner//EN\r\nCALSCALE:GREGORIAN\r\n';

    for (const r of filtered) {
        const slot = (r.meal_slot || '').toLowerCase();
        const hour = slot === 'breakfast' ? 8 : slot === 'lunch' ? 12 : 19;
        const start = `${r.plan_date.replace(/-/g, '')}T${String(hour).padStart(2, '0')}0000`;
        const end = `${r.plan_date.replace(/-/g, '')}T${String(hour + 1).padStart(2, '0')}0000`;
        const summary = escapeIcsText(`${r.meal_slot}: ${r.title}`);
        ics += 'BEGIN:VEVENT\r\n';
        ics += `UID:meal-${r.plan_date}-${r.meal_slot}-${r.title.replace(/\s/g, '-')}@mealplanner\r\n`;
        ics += `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z\r\n`;
        ics += `DTSTART:${start}\r\n`;
        ics += `DTEND:${end}\r\n`;
        ics += `SUMMARY:${summary}\r\n`;
        ics += 'END:VEVENT\r\n';
    }

    ics += 'END:VCALENDAR\r\n';
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8' }).send(ics);
});

// GET /api/calendar/feed-url — return feed URL for current user (requires auth)
app.get('/api/calendar/feed-url', requireAuth, async (req, res) => {
    try {
        const token = await ensureCalendarToken(req.session.userId);
        const baseUrl = req.protocol + '://' + req.get('host');
        res.json({ url: `${baseUrl}/api/calendar/feed.ics?token=${token}` });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── WhatsApp API (protected so only logged-in user can use) ───

app.get('/api/whatsapp/status', requireAuth, (req, res) => {
    res.json(whatsapp.getStatus());
});

app.post('/api/whatsapp/connect', requireAuth, (req, res) => {
    whatsapp.startConnection();
    res.json({ success: true });
});

app.post('/api/whatsapp/reset', async (req, res) => {
    if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Not authenticated' });
    try {
        await whatsapp.fullReset();
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/whatsapp/chats', requireAuth, async (req, res) => {
    try {
        const chats = await whatsapp.getChats();
        res.json({ success: true, chats });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/whatsapp/test-reminders', requireAuth, async (req, res) => {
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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n🌿 Meal Planner running at http://localhost:${PORT}`);
    console.log(`   Data: ${dataDir} (sessions in memory)\n`);
});
