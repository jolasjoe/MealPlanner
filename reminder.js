const whatsapp = require('./whatsapp');

/**
 * Format the morning meal plan message for a single day.
 */
function formatMorningMessage(dayPlan, householdSize) {
    const { day, meals } = dayPlan;
    let msg = `🍴 *Today's Meal Plan (${day})* — for ${householdSize} people\n\n`;

    if (meals.breakfast) {
        msg += `☀️ *Breakfast:* ${meals.breakfast.title}`;
        msg += ` _(${meals.breakfast.region})_`;
        msg += ` — GI: ${meals.breakfast.gi}, ${meals.breakfast.calories} kcal`;
        if (meals.breakfast.batterStatus) {
            msg += `\n   🔄 _${meals.breakfast.batterStatus}_`;
        }
        msg += '\n';
    }

    if (meals.lunch) {
        msg += `🍛 *Lunch:* ${meals.lunch.title}`;
        msg += ` _(${meals.lunch.region})_`;
        msg += ` — GI: ${meals.lunch.gi}, ${meals.lunch.calories} kcal\n`;
    }

    if (meals.dinner) {
        msg += `🌙 *Dinner:* ${meals.dinner.title}`;
        msg += ` _(${meals.dinner.region})_`;
        msg += ` — GI: ${meals.dinner.gi}, ${meals.dinner.calories} kcal\n`;
    }

    return msg.trim();
}

/**
 * Format the evening prep reminder for a single day.
 */
function formatEveningMessage(dayPlan, nextDayPlan) {
    const { day } = dayPlan;
    let msg = `⚠️ *Tonight's Prep (${day} Evening)*\n\n`;
    let hasTasks = false;

    // Check if tomorrow's breakfast needs soaking / fermentation prep
    if (nextDayPlan && nextDayPlan.meals.breakfast) {
        const bf = nextDayPlan.meals.breakfast;
        if (bf.prepNote) {
            msg += `🫧 ${bf.prepNote}\n`;
            msg += `   → For tomorrow's _${bf.title}_\n`;
            hasTasks = true;
        }
    }

    // Batter status from today
    if (dayPlan.meals.breakfast && dayPlan.meals.breakfast.batterStatus) {
        // Batter was used today (leftover), no new prep needed
    } else if (dayPlan.meals.breakfast && dayPlan.meals.breakfast.prepNote && nextDayPlan) {
        // Today we soaked for a fermented item — reminder about grinding tomorrow
        msg += `🔄 _Batter from today's soak will be ready to grind tomorrow morning._\n`;
        hasTasks = true;
    }

    if (!hasTasks) {
        msg += `✅ No prep needed tonight. Enjoy your evening! 🌿`;
    }

    return msg.trim();
}

/**
 * Run the test mode: 1 second = 1 day.
 * Sends 7 morning + 7 evening messages over ~14 seconds.
 *
 * @param {string} targetNumber — phone number with country code (e.g. "919876543210")
 * @param {Array} plan — the 7-day plan array from the generate-plan API
 * @param {number} householdSize — number of people
 * @param {function} onProgress — callback(dayIndex, type, status) for real-time UI updates
 * @returns {Promise<{sent: number, errors: string[]}>}
 */
async function startTestMode(targetNumber, plan, householdSize, onProgress = () => { }) {
    const results = { sent: 0, errors: [] };

    for (let i = 0; i < plan.length; i++) {
        const dayPlan = plan[i];
        const nextDayPlan = i < plan.length - 1 ? plan[i + 1] : null;

        // ── Morning message ──
        try {
            onProgress(i, 'morning', 'sending');
            const morningMsg = formatMorningMessage(dayPlan, householdSize);
            await whatsapp.sendMessage(targetNumber, morningMsg);
            results.sent++;
            onProgress(i, 'morning', 'sent');
        } catch (err) {
            results.errors.push(`Day ${i + 1} morning: ${err.message}`);
            onProgress(i, 'morning', 'error');
        }

        // Brief pause between morning and evening (500ms)
        await sleep(500);

        // ── Evening message ──
        try {
            onProgress(i, 'evening', 'sending');
            const eveningMsg = formatEveningMessage(dayPlan, nextDayPlan);
            await whatsapp.sendMessage(targetNumber, eveningMsg);
            results.sent++;
            onProgress(i, 'evening', 'sent');
        } catch (err) {
            results.errors.push(`Day ${i + 1} evening: ${err.message}`);
            onProgress(i, 'evening', 'error');
        }

        // 1 second = 1 day (pause before next day, except on last day)
        if (i < plan.length - 1) {
            await sleep(1000);
        }
    }

    return results;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = { startTestMode, formatMorningMessage, formatEveningMessage };
