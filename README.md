# Meal Planner

A South Indian diet meal-planning app with WhatsApp reminders. Plan meals, manage recipes, and get prep reminders via WhatsApp.

## Features

- Recipe and meal plan management
- South Indian–focused design (batter lifecycle, thali composition, regional styles)
- WhatsApp integration for reminders and QR-based linking
- SQLite-backed API served by Express
- XSL-based meal plan and prep schedule views

## Prerequisites

- **Node.js** (v18+ recommended)
- **WhatsApp** account (for reminder bot)
- Optional: **FFmpeg** if using media features with WhatsApp

## Setup

1. **Clone the repo** (or use this folder after pushing to GitHub):

   ```bash
   git clone https://github.com/YOUR_USERNAME/MealPlanner.git
   cd MealPlanner
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Create and seed the database:**

   ```bash
   node seed.js
   ```

   This creates `mealplanner.db` and loads seed data from `recipes_seed.json` and `schema.sql`.

4. **Start the server:**

   ```bash
   node server.js
   ```

   The app runs at **http://localhost:3000**.

5. **Connect WhatsApp (optional):**  
   Open the app in the browser and use the WhatsApp section to scan the QR code and link your number for reminders.

## Project layout

| Path | Description |
|------|-------------|
| `server.js` | Express API and static server |
| `whatsapp.js` | WhatsApp Web.js client and message handling |
| `reminder.js` | Cron-based reminder logic |
| `seed.js` | DB init and seed from `recipes_seed.json` |
| `schema.sql` | SQL schema for the app |
| `public/` | Frontend assets |
| `mealplan.xsl` / `prepschedule.xsl` | XSL for meal plan and prep views |
| `DESIGN.md` | Full design doc (South Indian optimizations, health rules, etc.) |

## License

ISC
