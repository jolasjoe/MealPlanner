const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const fs = require('fs');
const path = require('path');

let client = null;
let status = { ready: false, qrPending: false, qrCodeDataUrl: null, phoneInfo: null };

const SESSION_DIR = path.join(__dirname, '.wwebjs_auth');

function resetStatus() {
    status = { ready: false, qrPending: false, qrCodeDataUrl: null, phoneInfo: null };
}

/**
 * Wipe all saved session data.
 */
function clearSessionData() {
    try {
        if (fs.existsSync(SESSION_DIR)) {
            const entries = fs.readdirSync(SESSION_DIR);
            for (const entry of entries) {
                fs.rmSync(path.join(SESSION_DIR, entry), { recursive: true, force: true });
            }
            console.log('[WA] Session data cleared.');
        }
    } catch (err) {
        console.warn('[WA] Could not clear session data:', err.message);
    }
}

/**
 * Destroy client safely.
 */
async function cleanupClient() {
    if (client) {
        try { await client.destroy(); } catch (_) { }
        client = null;
    }
}

/**
 * Full reset: destroy client, wipe sessions, reset status.
 */
async function fullReset() {
    console.log('[WA] Running full reset...');
    await cleanupClient();
    clearSessionData();
    resetStatus();
}

/**
 * Start the WhatsApp client (QR code flow).
 * Generates a base64 QR data URL for the web UI.
 */
function startConnection() {
    if (client) return;

    console.log('🔄 Starting WhatsApp client connection...');
    client = new Client({
        authStrategy: new LocalAuth({ clientId: 'mealplanner' }),
        puppeteer: {
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--no-first-run',
                '--disable-gpu'
            ]
        }
    });

    client.on('qr', async (qr) => {
        status.qrPending = true;
        status.ready = false;
        try {
            status.qrCodeDataUrl = await qrcode.toDataURL(qr);
            console.log('📱 QR Code generated for web UI.');
        } catch (err) {
            console.error('Failed to generate QR data URL:', err);
        }
    });

    client.on('authenticated', () => {
        console.log('🔐 WhatsApp authenticated.');
        status.qrPending = false;
        status.qrCodeDataUrl = null;
    });

    client.on('auth_failure', (msg) => {
        console.error('❌ WhatsApp auth failure:', msg);
        resetStatus();
        cleanupClient();
    });

    client.on('ready', () => {
        status.ready = true;
        status.qrPending = false;
        status.qrCodeDataUrl = null;
        status.phoneInfo = client.info?.wid?.user || null;
        console.log(`✅ WhatsApp client ready! Connected as: ${status.phoneInfo}`);
    });

    client.on('disconnected', (reason) => {
        console.log('⚠️  WhatsApp disconnected:', reason);
        resetStatus();
        cleanupClient();
    });

    client.initialize();
}

function getStatus() {
    return { ...status };
}

async function getChats() {
    if (!client || !status.ready) return [];
    try {
        // Fetch regular chats + groups
        console.log('[WA] Fetching chats...');
        const chats = await client.getChats();
        console.log(`[WA] Got ${chats.length} chats.`);
        const mapped = chats
            .filter(c => c && (c.id && c.id._serialized || typeof c.id === 'string'))
            .map(c => {
                const id = (c.id && c.id._serialized) || (typeof c.id === 'string' ? c.id : '');
                const isChannel = !!c.isChannel;
                const name = c.name || (isChannel ? 'Unknown Channel' : (c.id && c.id.user) || 'Unknown');
                return {
                    id,
                    name,
                    isGroup: !!c.isGroup,
                    isChannel
                };
            });

        // Fetch channels (newsletters) — read from store and build id+name only to avoid getChatModel/description errors
        let channels = [];
        try {
            console.log('[WA] Fetching channels...');
            const rawResult = await client.pupPage.evaluate(async () => {
                const arr = window.Store.WAWebNewsletterMetadataCollection?.getModelsArray?.() || [];
                const out = [];
                for (const ch of arr) {
                    if (!ch || !ch.id) continue;
                    let name = (ch.formattedTitle || ch.name || ch.title || ch.subject || '').trim();
                    if (!name && ch.newsletterMetadata) {
                        try {
                            const s = ch.newsletterMetadata.serialize?.() || {};
                            const tm = s.titleMetadata || {};
                            name = (tm.title || tm.name || s.name || s.title || s.subject || s.formattedTitle || '').trim();
                            if (!name && typeof s.nameElementValue === 'string') name = s.nameElementValue.trim();
                        } catch (_) {}
                    }
                    if (!name && ch.newsletterMetadata && typeof ch.newsletterMetadata.name === 'string') name = ch.newsletterMetadata.name.trim();
                    if (!name) name = 'Channel';
                    out.push({ id: ch.id._serialized || ch.id, name });
                }
                return { channels: out };
            });
            const rawChannels = rawResult && rawResult.channels ? rawResult.channels : (Array.isArray(rawResult) ? rawResult : []);
            if (rawChannels && rawChannels.length > 0) {
                channels = rawChannels
                    .filter(c => c && c.id)
                    .map(c => ({
                        id: typeof c.id === 'string' ? c.id : (c.id && c.id._serialized) || '',
                        name: c.name || 'Unknown Channel',
                        isGroup: false,
                        isChannel: true
                    }))
                    .filter(c => c.id);
            }
        } catch (chErr) {
            console.warn('[WA] getChannels() error:', chErr.message);
        }

        const mappedIds = new Set(mapped.map(c => c.id));
        const extraChannels = channels.filter(ch => ch.id && !mappedIds.has(ch.id));
        const all = [...mapped, ...extraChannels].filter(c => c && c.id);
        all.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        console.log(`[WA] Total: ${mapped.length} chats + ${channels.length} channels = ${all.length}`);
        return all;
    } catch (err) {
        console.error('[WA] getChats failed:', err.message);
        throw new Error('Could not fetch chats. Please try again or Reset.');
    }
}

async function sendMessage(chatId, text) {
    if (!client || !status.ready) throw new Error('WhatsApp not connected.');
    let finalId = chatId;
    if (/^\d{10}$/.test(chatId)) finalId = `91${chatId}@c.us`;
    else if (!chatId.includes('@')) finalId = `${chatId}@c.us`;
    await client.sendMessage(finalId, text);
}

module.exports = { startConnection, fullReset, getStatus, getChats, sendMessage };
