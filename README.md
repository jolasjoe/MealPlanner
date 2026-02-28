# Meal Planner

A multi-user South Indian diet meal-planning app with WhatsApp integration, in-app agenda calendar, and external calendar (.ics) support. Register an account, generate weekly plans tailored to your health conditions, save them, and get WhatsApp reminders for meals and prep.

## Features

- **User accounts** — Register / login with username and password (bcrypt-hashed, session-based auth)
- **Multi-user** — Each user has isolated plans and preferences; designed for hosted deployment
- **Weekly meal plan generation** — South Indian-focused engine with batter lifecycle, health-condition rules, and regional style filters
- **Plan persistence** — Save, list, and view plans per week (Monday–Sunday); one plan per calendar week per user
- **In-app agenda calendar** — View meals and prep tasks for a week, with WhatsApp reminder labels (7 AM menu, 8 PM prep)
- **.ics calendar feed** — Subscribe in Google Calendar, Outlook, or Apple Calendar via a per-user token-secured URL
- **WhatsApp integration** — QR-based linking, chat selection, and a test reminder mode (1 s = 1 day)
- SQLite-backed Express API

## Prerequisites

- **Node.js** v18+
- **Python 3** (required by `node-gyp` to compile the `sqlite3` native module)
- **WhatsApp** account (optional, for the reminder bot)

## Setup

1. **Clone the repo:**

   ```bash
   git clone https://github.com/jolasjoe/MealPlanner.git
   cd MealPlanner
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Seed the database:**

   ```bash
   npm run seed
   ```

   This creates `data/mealplanner.db` with the schema and seed recipes.

4. **Start the server:**

   ```bash
   npm start
   ```

   Open **http://localhost:3000**, register a new account, and start planning.

5. **Connect WhatsApp (optional):**
   After logging in, use the WhatsApp section to scan the QR code and link your number for reminders.

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP listen port |
| `SESSION_SECRET` | dev fallback | Secret for signing session cookies (set in production) |
| `MEALPLANNER_DATA_DIR` | `./data` | Directory for SQLite database files |
| `MEALPLANNER_USE_SQLITE_SESSIONS` | unset | Set to `1` to persist sessions in SQLite instead of memory |

## Project layout

| Path | Description |
|------|-------------|
| `server.js` | Express API: auth, plans, agenda, .ics feed, WhatsApp routes |
| `whatsapp.js` | WhatsApp Web.js client and message handling |
| `reminder.js` | Reminder formatting and test-mode logic (1 s = 1 day) |
| `seed.js` | DB init: drops and recreates `data/mealplanner.db` from schema + seed data |
| `schema.sql` | SQL schema (`recipes`, `user_profiles`, `meal_plans`) |
| `public/` | Frontend: login, dashboard, plan wizard, agenda, calendar feed UI |
| `data/` | Runtime database files (git-ignored) |
| `DESIGN.md` | Full design doc (South Indian optimizations, health rules, architecture) |

## License

ISC
