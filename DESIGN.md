# Meal Planner: South Indian Diet Design Doc

## Status (Feb 2026)

### Implemented
- **User authentication**: Register / login with bcrypt-hashed passwords, session-based auth (in-memory by default; optional SQLite sessions via `MEALPLANNER_USE_SQLITE_SESSIONS=1`).
- **Multi-user support**: Each user's plans, profile, and preferences are isolated by `user_id`. Designed for hosted, multi-user deployment.
- **Recipe engine**: SQLite schema (`recipes`, `user_profiles`, `meal_plans`), health-condition filters for the top 10 Indian chronic conditions, basic batter lifecycle support (`is_fermented`, `batter_yield_servings`), household-size aware weekly plan generation.
- **Plan persistence**: Save, list, and view meal plans per user per week (Monday–Sunday). One plan per user per calendar week; saving replaces any existing plan for that week.
- **4-step web UI**: Household size → diet → conditions → review/confirm, with login/register screen and a dashboard showing saved plan weeks.
- **In-app agenda calendar**: Shows meals and prep tasks for a selected week, with labels indicating when the user will receive WhatsApp reminders (7:00 AM daily menu, 8:00 PM prep).
- **.ics calendar feed**: Per-user iCal feed (`/api/calendar/feed.ics?token=SECRET`) for subscribing in Google Calendar, Outlook, or Apple Calendar. Token-based access; no OAuth required.
- **WhatsApp integration**: QR-based linking, chat selection, and a **test reminder run** (1 second = 1 day).

### Planned / not yet implemented
- `batter_tracking` and `prep_tasks` as standalone DB-driven flows
- Festival-calendar logic and strict thali-composition constraints
- Cron-based WhatsApp reminders running on a VPS
- Meal plan templates (save/reuse plans across weeks)
- Rate-limiting on login/register endpoints

The rest of this document describes the **target system**; use the status notes above to distinguish what is live vs. future work.

## 1. Advanced South Indian Specific Optimizations

### A. The "Batter Lifecycle" Management
In South Indian kitchens, batter (Idli/Dosa/Appam) is a multi-day asset. The system should treat batter as a "Produced Ingredient" with its own state:
*   **States:** Soaking -> Grinding -> Fermenting -> Ready -> Sour (Best for Paniyaram/Uttapam).
*   **Automation:** If a user plans "Idli" for Tuesday morning, the system must trigger:
    *   **Monday 8:00 AM:** "Reminder: Soak Rice & Urad Dal."
    *   **Monday 8:00 PM:** "Reminder: Grind and set for fermentation."
*   **Batch Awareness:** The auto-planner considers batter yield. If batter is prepared for Tuesday Idli, leftover batter is automatically scheduled for Wednesday Dosa/Paniyaram/Uttapam, avoiding waste.

### B. "Thali/Bhojanam" Composition Logic
A "Full Meal" is not one recipe but a set of slots. The schema should enforce a traditional balance:
1.  **Base:** (Steamed Rice / Ragi Mudde / Millet Rice)
2.  **The 'Wet' Component (The Pouring Dish):** (Sambar / Rasam / Kuzhambu / Dal)
3.  **The 'Dry' Component (Sides):** (Poriyal / Thoran / Vepudu / Koottu)
4.  **Probiotic/Coolant:** (Curd / Buttermilk / Pachadi)
5.  **Crunch/Add-on:** (Appalam / Pickle / Podi)

### C. Regional & Festival Tagging (Diversity by Default)
South Indian cuisine varies drastically by state. The system defaults to a **diverse, multi-regional plan** that draws from all styles for maximum variety.

*   **Regional Styles (included by default):**
    *   🌶️ **Chettinad** — Bold, peppery & meat-forward. Known for Kuzhambu and pepper chicken.
    *   🙏 **Udupi** — Pure Satvik, no onion/garlic. Temple-kitchen traditions with coconut & jaggery.
    *   🥥 **Malabar** — Coconut-rich, rice-heavy. Famous for Appam, Stew, and Malabar Biryani.
    *   🔥 **Andhra/Telangana** — Fiery, tangy with generous use of chillies & tamarind. Known for Pappu and Gongura.
    *   🌿 **Tamil Nadu (General)** — Balanced home cooking with Sambar, Rasam, and Poriyal traditions.
    *   🏔️ **Kodagu (Coorg)** — Pork and game-meat centric, with Bamboo Shoot and Kachampuli (vinegar) flavors.
    *   ⛵ **Mangalorean** — Coastal, fish-centric with Bunt and GSB traditions. Neer Dosa, Fish Curry.

*   **User Input:** Instead of selecting a style, the user is asked:
    > "A diverse meal plan includes all South Indian regional styles. Would you like to **exclude** any?"
    > (Select any to exclude, or press Enter for maximum diversity)

*   **Festival Logic:** Link recipes to Hindu/local calendars (e.g., *Sakkarai Pongal* for Pongal, *Puran Poli/Obbattu* for Ugadi).

### D. Nutritional Balance (The Carb vs. Protein Problem)
South Indian diets can be carb-heavy. The database should track:
*   **Glycemic Index (GI):** Flagging high-carb white rice meals and suggesting Ragi, Foxtail Millet, or Brown Rice alternatives.
*   **Bioavailability:** Tracking if Vitamin C (Lemon/Tamarind) is paired with Iron-rich greens (Siru Keerai) for better absorption.

### E. Fat Loss Strategy (South Indian Context)
To optimize for fat loss (Low Carb, Low Fat, High Protein/Fiber):
1.  **The "Grain Swap" Rule:** Replace White Rice/Maida with:
    *   **Millets:** Foxtail (Tenai), Little (Samai), Kodo (Varagu) – higher fiber, lower GI.
    *   **Ragi (Finger Millet):** High calcium and satiety.
    *   **Cauliflower "Rice":** For stir-fry (Poriyal) based meals.
2.  **Protein Anchors:**
    *   **Vegetarian:** Sprouted Green Gram (Pasi Payiru), Sundal (Chickpeas/Lentils), Paneer (in moderation), Soy Chunks (Mealmaker).
    *   **Non-Veg:** Skinless Chicken, Lean Fish (Sankara/Nethili), Egg Whites.
3.  **The "Oil & Coconut" Audit:**
    *   Shift from deep-frying (Vadai/Bajjis) to steaming (Idli/Kozhukattai) or air-frying.
    *   Reduce grated coconut in Poriyals; use crushed peanuts or roasted chana dal powder for texture instead.
4.  **Fiber Maximization:**
    *   Double the portion of "Keerai" (Greens) and watery vegetables (Bottle Gourd, Ridge Gourd, Ash Gourd).

### F. Health Condition Rule Engine
The system applies specific filters based on health conditions. Users select from the following tags:

| Tag | Description | Rule Applied |
|---|---|---|
| 🩺 **PCOS** | Polycystic Ovary Syndrome — hormonal imbalance affecting metabolism. | Low-GI millets/grains, high fiber, anti-inflammatory spices (Turmeric, Ginger). Avoid refined carbs & excess dairy. |
| 🦋 **Thyroid** | Hypothyroid/Hashimoto's — underactive thyroid affecting energy & weight. | Limit goitrogenic vegetables (raw Cabbage/Cauliflower). Focus on Selenium/Zinc-rich foods. Cook cruciferous properly. |
| 💓 **Blood Pressure (BP)** | Hypertension — elevated blood pressure requiring sodium management. | Low sodium. Replace excess salt with acidic flavorings (Lemon/Amla). Limit traditional pickles/papads. Add potassium-rich foods (Banana Stem, Ash Gourd). |
| 🍬 **Diabetes (Type 2)** | Insulin resistance — poor blood sugar regulation. | Strict low-GI only. Replace white rice with millets. Add cinnamon/fenugreek. Portion-control carbs per meal. |
| ⚖️ **Obesity** | BMI ≥ 30 — excess body weight with associated health risks. | Calorie-deficit focus. Increase protein anchors (Sundal, Lean Meats). Replace fried items with steamed/grilled. Reduce rice portions, increase vegetable bulk. |
| 🏋️ **High Body Fat %** | Elevated body fat ratio — even at normal BMI (skinny fat). | "Grain Swap" rule enforced. Double protein targets. Replace coconut oil/ghee excess with measured portions. Add thermogenic spices (Black Pepper, Cinnamon). |
| 🫀 **High Cholesterol** | Elevated LDL — risk factor for cardiovascular disease. | Minimize coconut-heavy gravies. Replace with tamarind/tomato bases. Avoid egg yolks, organ meats. Add soluble fiber (Oats Idli, Barley Kanji). |
| 🩸 **Anemia** | Low hemoglobin — iron deficiency causing fatigue. | Pair iron-rich greens (Siru Keerai, Drumstick Leaves) with Vitamin C (Lemon Rice, Rasam). Avoid tea/coffee with meals. Add jaggery-based desserts. |
| 🫃 **Bloating / IBS** | Irritable Bowel Syndrome — digestive sensitivity & gas. | Reduce raw onions, excess chickpeas, and raw salads. Prefer cooked vegetables. Add fermented foods (Mor Kuzhambu, Curd Rice) for probiotics. Limit portion sizes. |
| 🦴 **Calcium Deficiency** | Weak bones / Osteoporosis risk — common in women over 35. | Add Ragi-based recipes (Ragi Mudde, Ragi Dosa). Include sesame/til chutney. Emphasize curd/buttermilk as probiotic + calcium source. |
| 🤰 **Pregnancy / Postpartum** | Nutritional needs during pregnancy or recovery after delivery. | High folate (greens, lentils), Iron-rich foods, moderate ghee. Traditional recipes: Urad Dal Laddu, Dry Ginger Coffee, Paal Payasam. Avoid papaya, excess turmeric. |
| 💤 **Stress / Poor Sleep** | Chronic stress affecting cortisol & sleep quality. | Add magnesium-rich foods (Ragi, Banana). Include warm milk with turmeric (Golden Milk). Light dinners (Kanji/Soup). Avoid heavy/spicy dinners. |

### G. Household Size & Portioning
Meal plans are generated for the specified number of people. This affects:
*   **Ingredient quantities** in the prep schedule & shopping list.
*   **Batter yield calculations** — e.g., 2 cups batter for 2 people vs. 5 cups for a family of 5.
*   **Leftover management** — larger households have less leftover; smaller ones can reuse batter/curries across meals.

---

## 2. Refined Database Schema (Conceptual)

### `Recipes` Table
*   `id`: Primary Key
*   `title`, `category`, `region_tag`
*   `is_fermented`: Boolean
*   `fermentation_hours`, `soaking_hours`
*   `glycemic_index`: (Low, Medium, High)
*   `sodium_level`: (Low, Medium, High)
*   `is_goitrogenic`: Boolean
*   `is_pcos_friendly`: Boolean
*   `is_cholesterol_friendly`: Boolean
*   `is_gut_friendly`: Boolean
*   `macros`: {protein, fiber, fat, carbs}

### `User_Profile` Table
*   `conditions`: JSON array of health tags — (PCOS, Thyroid, BP, Diabetes, Obesity, High Body Fat, High Cholesterol, Anemia, Bloating/IBS, Calcium Deficiency, Pregnancy/Postpartum, Stress/Poor Sleep)
*   `diet_type`: (Veg, Non-Veg Mix)
*   `household_size`: Number of people being planned for (default: 2)
*   `excluded_regions`: JSON array of regional styles to exclude (default: empty = all regions included)
*   `daily_goals`: {calories, protein_min}

---

## 3. System Architecture

### A. User Input Flow (Day 0 Setup)

The system collects input through a guided, step-by-step flow. Each option is presented with a description to help the user make informed choices.

#### Step 1: Household Size
> "How many people are you planning meals for?"
> Enter a number (e.g., `2`)

#### Step 2: Diet Preference
> Select your diet preference:
> 1. 🥬 **Vegetarian** — Pure veg. No meat, fish, or eggs.
> 2. 🥚 **Eggetarian** — Vegetarian + eggs. No meat or fish.
> 3. 🍗 **Non-Veg Mix** — Includes chicken, fish, eggs. Balanced with veg days for variety.

#### Step 3: Health Conditions
> Select any health conditions that apply (comma-separated, or press Enter for none):
>
> 1. 🩺 **PCOS** — Hormonal imbalance affecting metabolism & weight.
> 2. 🦋 **Thyroid** — Underactive thyroid, affects energy & weight gain.
> 3. 💓 **Blood Pressure** — Hypertension, requires low-sodium diet.
> 4. 🍬 **Diabetes** — Type 2, needs strict blood sugar management.
> 5. ⚖️ **Obesity** — BMI ≥ 30, calorie-deficit and portion control focus.
> 6. 🏋️ **High Body Fat %** — Elevated fat ratio, needs protein-heavy plan.
> 7. 🫀 **High Cholesterol** — Elevated LDL, heart-healthy diet needed.
> 8. 🩸 **Anemia** — Iron deficiency, needs iron + Vitamin C pairing.
> 9. 🫃 **Bloating / IBS** — Digestive sensitivity, gut-friendly foods.
> 10. 🦴 **Calcium Deficiency** — Weak bones, Ragi & dairy focus.
> 11. 🤰 **Pregnancy / Postpartum** — Special nutritional needs.
> 12. 💤 **Stress / Poor Sleep** — Magnesium-rich, light dinner focus.

#### Step 4: Regional Style Exclusions (Optional)
> A diverse meal plan draws from all South Indian regional styles for the best variety.
> Would you like to **exclude** any styles? (comma-separated, or press Enter to include all):
>
> 1. 🌶️ **Chettinad** — Bold, peppery, meat-forward.
> 2. 🙏 **Udupi** — Pure Satvik, no onion/garlic.
> 3. 🥥 **Malabar** — Coconut-rich, rice-heavy.
> 4. 🔥 **Andhra/Telangana** — Fiery, tangy, chilli-heavy.
> 5. 🌿 **Tamil Nadu** — Balanced Sambar/Rasam/Poriyal traditions.
> 6. 🏔️ **Kodagu (Coorg)** — Pork & game-meat, bamboo shoot flavors.
> 7. ⛵ **Mangalorean** — Coastal, fish-centric, Neer Dosa tradition.

#### Step 5: Auto-Generated Meal Plan (Review & Edit)
**The system does NOT ask the user to manually fill meal slots.** Instead, it:

1.  **Auto-generates** a full 7-day meal plan using randomized selection from the recipe database, filtered by:
    *   Diet preference
    *   Health condition rules
    *   Excluded regions
    *   Household size (for portioning)
2.  **Applies Batter Lifecycle Management:**
    *   If a fermented recipe (Idli/Dosa) is randomly assigned, the system checks if batter is already "in progress" from a prior day.
    *   If batter was prepared earlier in the week, leftover-batter recipes (Paniyaram, Uttapam) are intelligently slotted in nearby days.
    *   Soaking/grinding prep tasks are auto-scheduled in the `Prep_Schedule`.
3.  **Ensures weekly balance:**
    *   No recipe repeated more than twice in a week.
    *   At least 3 different regional styles represented.
    *   Protein, fiber, and carb targets are macro-validated across the week.
4.  **Presents the plan to the user for review:**
    ```text
    📋 Here's your auto-generated meal plan for the week:

    ┌─ Monday ─────────────────────────────────────────┐
    │ 🌅 Breakfast: Millet Idli (Foxtail) — Tamil Nadu │
    │ 🍛 Lunch: Keerai Sambar + Carrot Poriyal         │
    │ 🌙 Dinner: Grilled Pepper Chicken — Chettinad    │
    └──────────────────────────────────────────────────┘

    ... (all 7 days shown) ...

    Would you like to edit any slot? (e.g., "Monday Dinner" or press Enter to confirm)
    ```
5.  **Edit loop:** User can swap individual slots by specifying the day/meal. The system suggests alternatives that maintain the health/macro balance.
6.  **Confirm:** Once the user presses Enter (no more edits), the plan is locked, and the Prep Schedule + Reminders are generated.

### B. The Scheduler (Core Logic)
A Python or Node.js engine that:
*   Reads the `Recipes` database.
*   Applies health-condition filters, diet-preference filters, and region exclusions.
*   Uses **weighted random selection** to assign recipes to `Meal_Slots`, respecting:
    *   Batter Lifecycle continuity
    *   Macro weekly targets
    *   No-repeat constraints
*   Generates a `Prep_Schedule` (the "Hidden Tasks" like fermentation, marination, or soaking).
*   Scales ingredient quantities by `household_size`.

### C. WhatsApp Integration (VPS Cron)
*   **Service:** A script using `whatsapp-web.js` or a simple HTTP hook to a WhatsApp API.
*   **Schedule:** Runs daily at 7:00 AM (Today's Menu) and 8:00 PM (Tomorrow's Prep/Soaking Reminders).
*   **Message Format:**
    ```text
    🍴 *Today's Meal Plan (Monday)* — for 3 people
    - Breakfast: Pesarattu with Ginger Chutney (High Protein)
    - Lunch: Foxtail Millet + Keerai Sambar + Carrot Poriyal
    - Dinner: Clear Chicken Soup + Egg Whites

    ⚠️ *Tonight's Prep:*
    - Soak Rice/Urad Dal for Tuesday Idli.
    ```

---

## 4. Implementation Plan
1.  **Database:** SQLite (Local, lightweight for VPS).
2.  **Backend:** Node.js (Express for Input, `node-cron` for scheduling).
3.  **Communication:** `whatsapp-web.js` (no API cost).
4.  **Meal Plan Engine:** Node.js module with randomized selection, batter lifecycle tracking, and macro validation.
