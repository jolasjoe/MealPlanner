# CLAUDE.md — MealPlanner Codebase Guide

This file gives AI assistants the context needed to work effectively in this repository.

---

## Project Overview

**MealPlanner** is a multi-user, web-based South Indian meal planning application. It generates personalized 7-day meal plans based on household size, diet preference (Veg/Egg/Non-Veg Mix), and up to 12 health conditions. It integrates with WhatsApp for automated morning/evening reminders.

**Tech Stack:**
- **Backend:** Node.js (CommonJS), Express 5, SQLite 3
- **Frontend:** Vanilla JavaScript SPA (no framework), HTML/CSS
- **Database:** SQLite via `sqlite3` npm package
- **Messaging:** `whatsapp-web.js` (Puppeteer/Chromium browser automation)
- **Scheduling:** `node-cron`
- **Auth:** bcrypt password hashing, `express-session`

---

## Repository Layout

```
MealPlanner/
├── server.js            # Express REST API (569 lines) — main backend
├── whatsapp.js          # WhatsApp Web.js client (200 lines)
├── reminder.js          # Reminder message formatting & test-mode logic
├── seed.js              # DB initialization (schema + seed data)
├── schema.sql           # SQLite schema (5 tables)
├── recipes_seed.json    # 80+ South Indian recipes with macros/flags
├── example_mealplan.xml       # Reference output (meal plan)
├── example_prepschedule.xml   # Reference output (prep schedule)
├── mealplan.xsl               # XSL stylesheet for meal plan rendering
├── prepschedule.xsl           # XSL stylesheet for prep schedule
├── public/
│   ├── index.html       # Single-page HTML (all 4 screens defined inline)
│   ├── app.js           # Frontend SPA logic (703 lines)
│   └── style.css        # Styles (24KB)
├── data/                # Runtime data dir (git-ignored)
│   └── mealplanner.db   # SQLite database (created at runtime)
├── .npmrc               # Sets python3 path for node-gyp (sqlite3 native)
├── .gitignore
├── package.json
├── README.md
└── DESIGN.md            # Deep design doc: health rules, batter lifecycle, etc.
```

---

## Development Setup

### Prerequisites
- Node.js (LTS)
- Python 3 (for node-gyp — native sqlite3 compilation)
- Chromium/Chrome (for WhatsApp Web.js)

### Install & Start
```bash
npm install        # Install all dependencies
npm run seed       # Initialize DB and load recipe seed data
npm start          # Start Express server on port 3000
```

Open `http://localhost:3000` in a browser.

### Environment Variables
| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3000` | HTTP listen port |
| `SESSION_SECRET` | `mealplanner-dev-secret-change-in-production` | Session cookie signing key |
| `MEALPLANNER_DATA_DIR` | `./data` | SQLite database directory |
| `MEALPLANNER_USE_SQLITE_SESSIONS` | (unset) | Set to `1` to persist sessions in SQLite (else in-memory) |

> **Important:** In production, always set `SESSION_SECRET` and `MEALPLANNER_USE_SQLITE_SESSIONS=1`. In-memory sessions are lost on server restart.

---

## Database Schema

Five tables defined in `schema.sql`, seeded by `seed.js`:

### `recipes`
Core recipe data. Key columns:
- `title`, `category` (Tiffin / Lunch / Dinner / Side / Snack), `region_tag`
- `diet_type`: `'Veg'`, `'Egg'`, `'Non-Veg'`
- `glycemic_index`, `sodium_level`
- Health flags (booleans): `is_pcos_friendly`, `is_cholesterol_friendly`, `is_gut_friendly`, `is_iron_rich`, `is_calcium_rich`, `is_low_calorie`, `is_magnesium_rich`, `is_goitrogenic`
- Fermentation data: `is_fermented`, `soaking_hours`, `fermentation_hours`, `batter_yield_servings`
- Macros per 100g: `protein`, `fiber`, `fat`, `carbs`, `calories`
- `ingredients`: JSON array (stored as string)

### `user_profiles`
- `id`, `username` (UNIQUE), `password_hash`
- `household_size` (default: 2)
- `conditions`: JSON array of health condition tags
- `diet_preference`: `'Veg'`, `'Egg'`, `'Non-Veg Mix'`
- `excluded_regions`: JSON array of region strings
- `daily_calorie_target`, `daily_protein_min`
- `calendar_feed_token`: Hex string for .ics feed access (no session required)

### `meal_plans`
- `plan_date` (ISO date), `meal_slot` (Breakfast / Lunch / Dinner)
- `recipe_id` (FK to recipes), `servings` (scaled by household size)
- `is_confirmed`: `0` = draft, `1` = confirmed

### `batter_tracking` *(planned, schema exists)*
Tracks fermented batter lifecycle: soaking → grinding → fermenting → ready → sour → used.

### `prep_tasks` *(planned, schema exists)*
Prep reminders linked to recipes and batter batches.

---

## API Reference

All endpoints return JSON. Protected endpoints require a session cookie (login first).

### Authentication
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/auth/register` | No | Create account `{username, password}` |
| POST | `/api/auth/login` | No | Login `{username, password}` |
| POST | `/api/auth/logout` | No | Destroy session |
| GET | `/api/auth/me` | Yes | Current user info (401 if not logged in) |

### Recipes
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/recipes` | No | All recipes |

### Meal Plans
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/generate-plan` | Yes | Generate a 7-day plan (not saved yet) |
| POST | `/api/plans` | Yes | Save a generated plan for a week |
| GET | `/api/plans` | Yes | List weeks with saved plans |
| GET | `/api/plans/:weekStart` | Yes | Load one week's saved plan |
| POST | `/api/swap-meal` | Yes | Get alternative recipes for one slot |

### Agenda & Calendar
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/plans/:weekStart/agenda` | Yes | Events with meal + prep times |
| GET | `/api/calendar/feed-url` | Yes | Get per-user .ics feed URL |
| GET | `/api/calendar/feed.ics?token=...` | Token | Subscribe in calendar apps |

### WhatsApp
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/whatsapp/status` | Yes | Connection status, QR code data URL |
| POST | `/api/whatsapp/connect` | Yes | Start QR code flow |
| POST | `/api/whatsapp/reset` | Yes | Disconnect and clear session |
| GET | `/api/whatsapp/chats` | Yes | Fetch chats/groups/channels |
| POST | `/api/whatsapp/test-reminders` | Yes | Run 7-day test (1s = 1 day) |

---

## Frontend Architecture (`public/app.js`)

Vanilla JS SPA with four screens — routing via `showScreen(name)`:

| Screen | ID | Purpose |
|--------|----|---------|
| Auth | `auth` | Login / register forms |
| Dashboard | `dashboard` | List of saved meal plan weeks |
| Wizard | `wizard` | 4-step plan creation flow |
| View Plan | `viewPlan` | Display saved plan with agenda, calendar URL, WhatsApp |

### Wizard Steps
1. **Step 1:** Household size selector (1–10 people)
2. **Step 2:** Diet preference (Veg / Egg / Non-Veg Mix)
3. **Step 3:** Health conditions (multi-select, 12 options)
4. **Step 4:** Plan display — show generated plan, swap individual meals, save

### Global State Object
```js
state = {
  householdSize: 2,
  dietPreference: 'Veg',
  conditions: [],
  excludedRegions: [],
  generatedPlan: null,
  currentWeekStart: null,
  whatsappStatus: { ready: false, qrCodeDataUrl: null }
}
```

### UI Patterns
- **Screen navigation:** `showScreen('screenName')` shows/hides `.screen` divs
- **WhatsApp polling:** Checks `/api/whatsapp/status` every 2 seconds during connection
- **Swap modal:** Overlay with alternative recipe cards; calls `/api/swap-meal`
- **MCQ cards:** Clickable `.option-card` elements with `selected` class toggle

---

## Key Code Patterns

### CommonJS Throughout
All files use `require()` / `module.exports`. There are **no ES modules** (`import`/`export`).

### Database Helpers (`server.js`)
```js
const dbAll = (sql, params) => new Promise((resolve, reject) => db.all(sql, params, cb));
const dbGet = (sql, params) => new Promise((resolve, reject) => db.get(sql, params, cb));
const dbRun = (sql, params) => new Promise((resolve, reject) => db.run(sql, params, cb));
```
Always use these wrappers — never call `db.all/get/run` directly in route handlers.

### Auth Guard
```js
function requireAuth(req, res, next) {
  if (!req.session?.userId) return res.status(401).json({ error: 'Not authenticated' });
  next();
}
```
Apply `requireAuth` as middleware to all protected routes.

### JSON Fields in SQLite
`conditions`, `excluded_regions`, and `ingredients` are stored as JSON strings. Always parse on read, stringify on write:
```js
conditions: JSON.parse(user.conditions || '[]')
```

### Health Condition Filtering
Conditions are stored as string tags. Each tag maps to a DB column flag:
```js
const conditionMap = {
  'PCOS': 'is_pcos_friendly',
  'High Cholesterol': 'is_cholesterol_friendly',
  // ...
};
```
The `/api/generate-plan` endpoint uses this map to add `WHERE` clauses to recipe queries.

### WhatsApp Session Management
- Session files live in `.wwebjs_auth/` (git-ignored)
- Cache in `.wwebjs_cache/` (git-ignored)
- Always call `/api/whatsapp/reset` before re-initializing to avoid stale Puppeteer sessions

### Calendar Feed Token
Generated once per user on first call to `/api/calendar/feed-url`:
```js
const token = crypto.randomBytes(24).toString('hex');
```
Stored in `user_profiles.calendar_feed_token`. No session required for the `.ics` endpoint.

---

## Naming Conventions

| Context | Convention | Example |
|---------|-----------|---------|
| Functions & variables | camelCase | `generatePlan`, `householdSize` |
| Constants | SCREAMING_SNAKE_CASE | `SESSION_DIR`, `MEALPLANNER_DATA_DIR` |
| DB helper functions | `db` prefix | `dbAll`, `dbGet`, `dbRun` |
| Health flag columns | `is_` prefix | `is_pcos_friendly`, `is_iron_rich` |
| Frontend state fields | camelCase matching API | `dietPreference`, `excludedRegions` |
| API JSON keys | camelCase | `weekStart`, `householdSize`, `mealSlot` |

---

## Testing

**No automated test framework is configured.** `npm test` exits with an error.

### Manual Testing Available
1. **WhatsApp Test Mode** (in UI):
   - Connects to a chat and simulates 7 days (1 second = 1 day)
   - Sends 14 messages total (morning + evening per day)
   - Output logged in `#waLog` div

2. **Reference files for output validation:**
   - `example_mealplan.xml` — Expected meal plan format
   - `example_prepschedule.xml` — Expected prep schedule format

### Adding Tests (recommended)
If adding tests, use Jest or Mocha. Install as a dev dependency and update the `test` script in `package.json`. Place tests in a `__tests__/` directory or alongside source files with `.test.js` suffix.

---

## Planned / Incomplete Features

These exist in `DESIGN.md` and partial schema but are **not yet implemented**:

- **Cron-based WhatsApp reminder scheduling** — `node-cron` is installed but scheduling logic is manual/test-only
- **Full `batter_tracking` workflow** — Schema exists, UI shows prep notes, but no backend lifecycle management
- **Full `prep_tasks` workflow** — Schema exists but no creation/management endpoints
- **Festival calendar integration** — Mentioned in design, not started
- **Thali composition constraints** — Design specifies Thali rules; current generation is simpler
- **Rate-limiting on auth endpoints** — No middleware currently applied
- **Meal plan templates** — Not implemented

---

## Important Files for Context

When working on any feature, these are the most important files to read first:

| Task | Files to Read |
|------|--------------|
| Backend API changes | `server.js`, `schema.sql` |
| Frontend UI changes | `public/app.js`, `public/index.html`, `public/style.css` |
| WhatsApp integration | `whatsapp.js`, `reminder.js`, relevant section of `server.js` |
| Database schema changes | `schema.sql`, `seed.js`, `recipes_seed.json` |
| Design/health rules | `DESIGN.md` |
| Recipe data | `recipes_seed.json` |

---

## Common Gotchas

1. **SQLite native module:** Requires Python 3 for compilation. If `npm install` fails, check `.npmrc` and ensure python3 is on PATH.

2. **WhatsApp session state:** If WhatsApp behaves unexpectedly (QR not showing, connection stuck), call `POST /api/whatsapp/reset` and try again. Don't delete `.wwebjs_auth/` manually while the server is running.

3. **Session persistence:** Default sessions are in-memory. On server restart, all users are logged out. Set `MEALPLANNER_USE_SQLITE_SESSIONS=1` to persist.

4. **DB initialization:** The `data/` directory and `mealplanner.db` file are created automatically by `server.js` on startup. Run `npm run seed` at least once to populate recipes — without this, plan generation will return empty results.

5. **Calendar feed token:** The `.ics` feed URL contains a per-user token. If you reset the token in the DB, existing calendar subscriptions will stop working.

6. **No explicit DB transactions:** SQLite auto-commit mode is used. Saving a meal plan does DELETE + multiple INSERTs without wrapping in a transaction — be aware of partial write failure scenarios.

7. **Macros are per 100g, not per serving:** When displaying nutritional information, remember to scale by serving size.
