// ─── State ────────────────────────────────────────────
const state = {
    currentStep: 1,
    householdSize: 2,
    dietPreference: null,
    conditions: [],
    excludedRegions: [],
    plan: null
};

// ─── DOM Refs ─────────────────────────────────────────
const progressFill = document.getElementById('progressFill');
const stepDots = document.querySelectorAll('.step-dot');

// ─── Navigation ───────────────────────────────────────
function goToStep(n) {
    document.querySelectorAll('.step').forEach(s => s.classList.remove('active'));
    document.getElementById(`step${n}`).classList.add('active');

    // Progress
    progressFill.style.width = `${(n / 5) * 100}%`;
    stepDots.forEach(dot => {
        const s = parseInt(dot.dataset.step);
        dot.classList.toggle('active', s === n);
        dot.classList.toggle('done', s < n);
    });

    state.currentStep = n;

    // Auto-trigger plan generation when arriving at step 5
    if (n === 5) generatePlan();
}

// Back buttons
document.querySelectorAll('.btn-back').forEach(btn => {
    btn.addEventListener('click', () => goToStep(parseInt(btn.dataset.target)));
});

// ─── Step 1: Household Size ───────────────────────────
const countDisplay = document.getElementById('countDisplay');
const countHint = document.getElementById('countHint');

const sizeHints = {
    1: 'Solo — single-serving recipes, minimal waste.',
    2: 'A couple — perfect portions, minimal leftovers.',
    3: 'Small family — batter batches will be just right.',
    4: 'Family of four — hearty portions, efficient cooking.',
    5: 'Large family — batch cooking and meal prep optimized.',
    6: 'Big household — bulk batter and large-pot recipes.',
};

function updateCount(val) {
    state.householdSize = Math.max(1, Math.min(10, val));
    countDisplay.textContent = state.householdSize;
    countHint.textContent = sizeHints[state.householdSize] || `Planning for ${state.householdSize} people.`;
}

document.getElementById('countMinus').addEventListener('click', () => updateCount(state.householdSize - 1));
document.getElementById('countPlus').addEventListener('click', () => updateCount(state.householdSize + 1));
document.getElementById('btn1Next').addEventListener('click', () => goToStep(2));

// ─── MCQ Logic ────────────────────────────────────────
function setupSingleSelect(containerId, onSelect) {
    const container = document.getElementById(containerId);
    container.querySelectorAll('.mcq-card').forEach(card => {
        card.addEventListener('click', () => {
            container.querySelectorAll('.mcq-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            onSelect(card.dataset.value);
        });
    });
}

function setupMultiSelect(containerId) {
    const container = document.getElementById(containerId);
    container.querySelectorAll('.mcq-card').forEach(card => {
        card.addEventListener('click', () => {
            card.classList.toggle('selected');
        });
    });
}

function getSelectedValues(containerId) {
    const container = document.getElementById(containerId);
    return [...container.querySelectorAll('.mcq-card.selected')].map(c => c.dataset.value);
}

// Step 2: Diet
setupSingleSelect('dietOptions', (val) => {
    state.dietPreference = val;
    document.getElementById('btn2Next').disabled = false;
});
document.getElementById('btn2Next').addEventListener('click', () => goToStep(3));

// Step 3: Conditions (multi-select)
setupMultiSelect('conditionOptions');
document.getElementById('btn3Next').addEventListener('click', () => {
    state.conditions = getSelectedValues('conditionOptions');
    goToStep(4);
});

// Step 4: Region Exclusions (multi-select)
setupMultiSelect('regionOptions');
document.getElementById('btn4Next').addEventListener('click', () => {
    state.excludedRegions = getSelectedValues('regionOptions');
    goToStep(5);
});

// ─── Step 5: Generate Plan ────────────────────────────
async function generatePlan() {
    const spinner = document.getElementById('loadingSpinner');
    const grid = document.getElementById('planGrid');
    const actions = document.getElementById('planActions');

    spinner.style.display = 'flex';
    grid.style.display = 'none';
    actions.style.display = 'none';

    const res = await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            householdSize: state.householdSize,
            dietPreference: state.dietPreference,
            conditions: state.conditions,
            excludedRegions: state.excludedRegions
        })
    });

    const data = await res.json();
    state.plan = data.plan;

    // Subtitle — derive diet from DOM if state was somehow missed
    if (!state.dietPreference) {
        const selectedDiet = document.querySelector('#dietOptions .mcq-card.selected');
        state.dietPreference = selectedDiet ? selectedDiet.dataset.value : 'Mixed';
    }
    const condStr = state.conditions.length > 0 ? ` | Conditions: ${state.conditions.join(', ')}` : '';
    const exclStr = state.excludedRegions.length > 0 ? ` | Excluded: ${state.excludedRegions.join(', ')}` : '';
    document.getElementById('planSubtitle').textContent =
        `For ${state.householdSize} people · ${state.dietPreference}${condStr}${exclStr}`;

    renderPlan(state.plan);

    // Reveal
    setTimeout(() => {
        spinner.style.display = 'none';
        grid.style.display = 'grid';
        actions.style.display = 'flex';
    }, 1200);
}

function renderPlan(plan) {
    const grid = document.getElementById('planGrid');
    grid.innerHTML = '';

    plan.forEach((dayData, dayIdx) => {
        const dayCard = document.createElement('div');
        dayCard.className = 'day-card';

        let mealsHTML = '';
        const slots = [
            { key: 'breakfast', label: 'Breakfast', icon: '🌅' },
            { key: 'lunch', label: 'Lunch', icon: '🍛' },
            { key: 'dinner', label: 'Dinner', icon: '🌙' }
        ];

        slots.forEach(slot => {
            const meal = dayData.meals[slot.key];
            if (!meal) return;

            let tagsHTML = `<span class="meal-tag tag-region">${meal.region}</span>`;
            tagsHTML += `<span class="meal-tag tag-gi">GI: ${meal.gi}</span>`;
            if (meal.calories) tagsHTML += `<span class="meal-tag tag-cal">${meal.calories} kcal</span>`;
            if (meal.batterStatus) tagsHTML += `<span class="meal-tag tag-batter">🔄 ${meal.batterStatus}</span>`;
            if (meal.prepNote) tagsHTML += `<span class="meal-tag tag-prep">⚠ ${meal.prepNote}</span>`;

            mealsHTML += `
                <div class="meal-row">
                    <div class="meal-slot">${slot.icon} ${slot.label}</div>
                    <div class="meal-info">
                        <div class="meal-title">${meal.title}</div>
                        <div class="meal-meta">${tagsHTML}</div>
                    </div>
                    <button class="meal-swap" title="Swap this meal"
                        data-day="${dayIdx}" data-slot="${slot.key}" data-id="${meal.id}">↻</button>
                </div>`;
        });

        dayCard.innerHTML = `
            <div class="day-header">
                <span class="day-name">${dayData.day}</span>
                <span class="day-servings">${dayData.servings} servings</span>
            </div>
            ${mealsHTML}`;

        grid.appendChild(dayCard);
    });

    // Swap buttons
    grid.querySelectorAll('.meal-swap').forEach(btn => {
        btn.addEventListener('click', () => {
            openSwapModal(parseInt(btn.dataset.day), btn.dataset.slot, parseInt(btn.dataset.id));
        });
    });
}

// ─── Swap Modal ───────────────────────────────────────
async function openSwapModal(dayIdx, slotKey, currentId) {
    const overlay = document.getElementById('swapOverlay');
    const title = document.getElementById('swapTitle');
    const optionsContainer = document.getElementById('swapOptions');

    title.textContent = `Swap ${state.plan[dayIdx].day} — ${slotKey.charAt(0).toUpperCase() + slotKey.slice(1)}`;
    optionsContainer.innerHTML = '<p style="color: var(--text-secondary); padding: 20px; text-align: center;">Loading alternatives...</p>';
    overlay.style.display = 'flex';

    const res = await fetch('/api/swap-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            category: slotKey,
            currentId,
            dietPreference: state.dietPreference,
            conditions: state.conditions,
            excludedRegions: state.excludedRegions
        })
    });

    const alternatives = await res.json();

    if (alternatives.length === 0) {
        optionsContainer.innerHTML = '<p style="color: var(--text-secondary); padding: 20px; text-align: center;">No alternatives available with your current filters.</p>';
        return;
    }

    optionsContainer.innerHTML = alternatives.map(alt => `
        <div class="swap-option" data-id="${alt.id}">
            <div class="swap-option-title">${alt.title}</div>
            <div class="swap-option-meta">
                <span>${alt.region}</span>
                <span>GI: ${alt.gi}</span>
                <span>${alt.calories} kcal</span>
                <span>${alt.protein}g protein</span>
            </div>
        </div>`).join('');

    optionsContainer.querySelectorAll('.swap-option').forEach(opt => {
        opt.addEventListener('click', () => {
            const alt = alternatives.find(a => a.id === parseInt(opt.dataset.id));
            state.plan[dayIdx].meals[slotKey] = alt;
            renderPlan(state.plan);
            overlay.style.display = 'none';
        });
    });
}

document.getElementById('swapClose').addEventListener('click', () => {
    document.getElementById('swapOverlay').style.display = 'none';
});

document.getElementById('swapOverlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) document.getElementById('swapOverlay').style.display = 'none';
});

// ─── Confirm Plan → Show WhatsApp Panel ───────────────
document.getElementById('btnConfirm').addEventListener('click', async () => {
    document.getElementById('confirmOverlay').style.display = 'flex';
    // Trigger connection and start polling
    await fetch('/api/whatsapp/connect', { method: 'POST' });
    pollWhatsAppStatus();
    if (window._waInterval) clearInterval(window._waInterval);
    window._waInterval = setInterval(pollWhatsAppStatus, 2000);
});

// ─── Poll WhatsApp Status ─────────────────────────────
async function pollWhatsAppStatus() {
    try {
        const res = await fetch('/api/whatsapp/status');
        const data = await res.json();
        const dot = document.getElementById('waDot');
        const text = document.getElementById('waStatusText');
        const qrContainer = document.getElementById('waQrContainer');
        const qrImage = document.getElementById('waQrImage');

        dot.className = 'wa-dot';

        if (data.ready) {
            // Connected!
            dot.classList.add('connected');
            text.textContent = `Connected as ${data.phoneInfo || 'unknown'}`;
            qrContainer.style.display = 'none';
            document.getElementById('waChatSelection').style.display = 'block';
            clearInterval(window._waInterval);

            // Wait 2 seconds for WhatsApp Web DOM to settle before fetching chats
            setTimeout(fetchWhatsAppChats, 2000);
        } else if (data.qrCodeDataUrl) {
            // QR available — show it
            dot.classList.add('pending');
            text.textContent = 'Scan QR code to connect';
            qrImage.src = data.qrCodeDataUrl;
            qrContainer.style.display = 'block';
            document.getElementById('waChatSelection').style.display = 'none';
            document.getElementById('btnTestReminders').disabled = true;
        } else {
            // Still initializing
            dot.classList.add('pending');
            text.textContent = 'Generating QR code...';
        }
    } catch (_) {
        document.getElementById('waStatusText').textContent = 'Cannot reach server';
    }
}

// ─── Fetch Chats and Build Searchable List ────────────
async function fetchWhatsAppChats() {
    const searchInput = document.getElementById('waChatSearch');
    const chatList = document.getElementById('waChatList');
    const loadingDiv = document.getElementById('waChatLoading');
    const pickerDiv = document.getElementById('waChatPicker');
    const selectedDiv = document.getElementById('waChatSelected');

    loadingDiv.style.display = 'block';
    pickerDiv.style.display = 'none';
    selectedDiv.style.display = 'none';
    searchInput.value = '';
    window._waSelectedChatId = null;

    let retries = 0;
    const maxRetries = 4;

    while (retries < maxRetries) {
        try {
            const res = await fetch('/api/whatsapp/chats');

            if (!res.ok) {
                throw new Error(`Server returned ${res.status}`);
            }

            const data = await res.json();

            if (data.success && data.chats && data.chats.length > 0) {
                // Add "Me" entry at the top
                const selfPhone = document.getElementById('waStatusText').textContent.split(' ')[2];
                const allChats = [];
                if (selfPhone) {
                    allChats.push({ id: selfPhone, name: 'Me (Send to myself)', isGroup: false, isChannel: false, isSelf: true });
                }
                allChats.push(...data.chats);
                window._waChats = allChats;

                // Build initial list
                renderChatList(allChats);

                // Hide loading, show picker
                loadingDiv.style.display = 'none';
                pickerDiv.style.display = 'block';

                // Set up search filtering
                searchInput.oninput = () => {
                    chatList.style.display = 'block'; // show list when typing (it may be hidden after selecting a chat)
                    const q = searchInput.value.toLowerCase().trim();
                    if (!q) {
                        renderChatList(window._waChats);
                        return;
                    }
                    const filtered = window._waChats.filter(c =>
                        c.name.toLowerCase().includes(q)
                    );
                    renderChatList(filtered);
                };

                return; // Success, exit loop
            } else {
                loadingDiv.textContent = 'No chats found — try Reset';
                return;
            }
        } catch (e) {
            console.warn(`[WA] Fetch chats attempt ${retries + 1} failed:`, e.message);
            retries++;
            if (retries >= maxRetries) {
                loadingDiv.textContent = 'Failed to load chats — try Reset';
            } else {
                loadingDiv.textContent = `⏳ Still loading chats (attempt ${retries + 1}/${maxRetries})...`;
                await new Promise(r => setTimeout(r, 3000)); // Wait 3s before retry
            }
        }
    }
}

function renderChatList(chats) {
    const chatList = document.getElementById('waChatList');
    chatList.innerHTML = '';

    if (chats.length === 0) {
        chatList.innerHTML = '<div style="padding: 12px; color: var(--text-tertiary); text-align: center;">No matches</div>';
        return;
    }

    chats.forEach(c => {
        let icon = '👤';
        if (c.isSelf) icon = '📲';
        else if (c.isChannel) icon = '📢';
        else if (c.isGroup) icon = '👥';

        const item = document.createElement('div');
        item.style.cssText = 'padding: 10px 14px; cursor: pointer; border-bottom: 1px solid var(--border); transition: background 0.15s; font-size: 14px;';
        item.innerHTML = `${icon} ${c.name}`;
        item.onmouseenter = () => item.style.background = 'rgba(37, 211, 102, 0.08)';
        item.onmouseleave = () => {
            if (window._waSelectedChatId !== c.id) item.style.background = '';
        };
        item.onclick = () => selectChat(c);
        chatList.appendChild(item);
    });
}

function selectChat(chat) {
    window._waSelectedChatId = chat.id;

    let icon = '👤';
    if (chat.isSelf) icon = '📲';
    else if (chat.isChannel) icon = '📢';
    else if (chat.isGroup) icon = '👥';

    const searchInput = document.getElementById('waChatSearch');
    searchInput.value = `${icon} ${chat.name}`;

    document.getElementById('waChatList').style.display = 'none';
    document.getElementById('waChatSelected').textContent = `Selected: ${chat.name}`;
    document.getElementById('btnTestReminders').disabled = false;
}

// Close chat list when clicking outside
document.addEventListener('click', (e) => {
    const chatList = document.getElementById('waChatList');
    const searchInput = document.getElementById('waChatSearch');
    if (chatList && searchInput && !chatList.contains(e.target) && e.target !== searchInput) {
        chatList.style.display = 'none';
    }
});

// ─── Reset WhatsApp ───────────────────────────────────
async function resetWhatsApp() {
    const resetBtn = document.getElementById('btnWaReset');
    resetBtn.disabled = true;
    resetBtn.textContent = 'Resetting...';

    if (window._waInterval) clearInterval(window._waInterval);

    try { await fetch('/api/whatsapp/reset', { method: 'POST' }); } catch (_) { }

    // Reset UI
    document.getElementById('waDot').className = 'wa-dot';
    document.getElementById('waStatusText').textContent = 'Connecting to WhatsApp...';
    document.getElementById('waQrContainer').style.display = 'none';
    document.getElementById('waChatSelection').style.display = 'none';
    document.getElementById('waChatLoading').style.display = 'block';
    document.getElementById('waChatPicker').style.display = 'none';
    document.getElementById('waChatSelected').style.display = 'none';
    document.getElementById('waChatSearch').value = '';
    document.getElementById('waChatList').style.display = 'none';
    document.getElementById('waChatSelected').textContent = '';
    window._waSelectedChatId = null;
    window._waChats = [];
    document.getElementById('btnTestReminders').disabled = true;
    document.getElementById('btnTestReminders').textContent = '🧪 Run Test Reminders (1s = 1d)';
    document.getElementById('waProgress').style.display = 'none';

    resetBtn.disabled = false;
    resetBtn.textContent = '🔄 Reset';

    // Start a fresh connection
    await fetch('/api/whatsapp/connect', { method: 'POST' });
    window._waInterval = setInterval(pollWhatsAppStatus, 2000);
}

// ─── Test Reminders ───────────────────────────────────
document.getElementById('btnTestReminders').addEventListener('click', async () => {
    const btn = document.getElementById('btnTestReminders');
    const chatId = window._waSelectedChatId;
    const progressDiv = document.getElementById('waProgress');
    const log = document.getElementById('waLog');

    btn.disabled = true;
    btn.classList.add('running');
    btn.textContent = '⏳ Sending reminders...';
    progressDiv.style.display = 'block';
    log.innerHTML = '<div class="log-entry log-day">Starting 7-day simulation (1 sec = 1 day)...</div>';

    try {
        const res = await fetch('/api/whatsapp/test-reminders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chatId: chatId,
                plan: state.plan,
                householdSize: state.householdSize
            })
        });

        const data = await res.json();

        if (data.success) {
            log.innerHTML += `<div class="log-entry log-sent">✅ ${data.messagesSent} messages sent successfully!</div>`;
            log.innerHTML += `<div class="log-entry">${data.summary}</div>`;
            if (data.errors.length > 0) {
                data.errors.forEach(err => {
                    log.innerHTML += `<div class="log-entry log-error">⚠ ${err}</div>`;
                });
            }
            btn.textContent = '✅ Test Complete! Run Again?';
        } else {
            log.innerHTML += `<div class="log-entry log-error">❌ ${data.error}</div>`;
            btn.textContent = '🧪 Retry Test';
        }
    } catch (err) {
        log.innerHTML += `<div class="log-entry log-error">❌ Network error: ${err.message}</div>`;
        btn.textContent = '🧪 Retry Test';
    }

    btn.classList.remove('running');
    btn.disabled = false;
    log.scrollTop = log.scrollHeight;
});

