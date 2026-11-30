"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuotaCounter = exports.sha256 = exports.WEBHOOK_EVENTS = exports.API_SCOPES = void 0;
exports.parseScopes = parseScopes;
exports.generateClientCredentials = generateClientCredentials;
exports.secretMatches = secretMatches;
exports.signAccessToken = signAccessToken;
exports.verifyAccessToken = verifyAccessToken;
exports.webhookHeaders = webhookHeaders;
exports.isPrivateIp = isPrivateIp;
exports.checkWebhookUrl = checkWebhookUrl;
const node_crypto_1 = require("node:crypto");
const node_net_1 = require("node:net");
/** Phase 6b (spec 6.19): public API building blocks (OAuth2 client credentials, scopes, quotas, signed outgoing webhooks, SSRF guard). */
exports.API_SCOPES = ['students:read', 'classes:read', 'news:read', 'grades:read'];
exports.WEBHOOK_EVENTS = ['student.created', 'news.published', 'payment.confirmed'];
function parseScopes(requested, allowed) {
    const list = typeof requested === 'string' ? requested.split(/[\s,]+/).filter(Boolean) : Array.isArray(requested) ? requested.map(String) : [];
    if (!list.length)
        throw new Error('at least one scope is required');
    const bad = list.filter((s) => !allowed.includes(s));
    if (bad.length)
        throw new Error(`unknown or forbidden scope: ${bad.join(', ')}`);
    return [...new Set(list)];
}
const sha256 = (s) => (0, node_crypto_1.createHash)('sha256').update(s).digest('hex');
exports.sha256 = sha256;
function generateClientCredentials() {
    return { client_id: `cli_${(0, node_crypto_1.randomBytes)(8).toString('hex')}`, client_secret: (0, node_crypto_1.randomBytes)(32).toString('base64url') };
}
function secretMatches(secret, storedHash) {
    const a = Buffer.from((0, exports.sha256)(secret), 'hex'), b = Buffer.from(storedHash, 'hex');
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
const b64 = (s) => Buffer.from(s).toString('base64url');
/** Stateless access token: base64url(claims).hmac. Short-lived (client credentials grant); revoking a client rejects its tokens at verification. */
function signAccessToken(secret, c) { const p = b64(JSON.stringify(c)); return `${p}.${(0, node_crypto_1.createHmac)('sha256', secret).update(p).digest('base64url')}`; }
function verifyAccessToken(secret, token, nowSec = Math.floor(Date.now() / 1000)) {
    const [p, sig] = token.split('.');
    if (!p || !sig || token.split('.').length !== 2)
        return null;
    const expected = (0, node_crypto_1.createHmac)('sha256', secret).update(p).digest();
    let given;
    try {
        given = Buffer.from(sig, 'base64url');
    }
    catch {
        return null;
    }
    if (given.length !== expected.length || !(0, node_crypto_1.timingSafeEqual)(given, expected))
        return null;
    try {
        const c = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
        return c.exp > nowSec && Array.isArray(c.scopes) ? c : null;
    }
    catch {
        return null;
    }
}
/** Fixed-window quota counter (in memory; use Redis for several API instances). */
class QuotaCounter {
    w = new Map();
    hit(key, limit, windowMs = 3600_000, now = Date.now()) {
        const cur = this.w.get(key);
        const w = cur && now - cur.start < windowMs ? cur : { start: now, n: 0 };
        if (w.n >= limit) {
            this.w.set(key, w);
            return { allowed: false, remaining: 0, resetAt: w.start + windowMs };
        }
        w.n++;
        this.w.set(key, w);
        return { allowed: true, remaining: limit - w.n, resetAt: w.start + windowMs };
    }
}
exports.QuotaCounter = QuotaCounter;
function webhookHeaders(secret, event, body, nowSec = Math.floor(Date.now() / 1000)) {
    return { 'content-type': 'application/json', 'x-em-event': event, 'x-em-timestamp': String(nowSec), 'x-em-signature': (0, node_crypto_1.createHmac)('sha256', secret).update(`${nowSec}.${body}`).digest('hex') };
}
function isPrivateIp(ip) {
    const v = (0, node_net_1.isIP)(ip);
    if (!v)
        return false;
    if (v === 4) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
    }
    const l = ip.toLowerCase();
    if (l.startsWith('::ffff:'))
        return isPrivateIp(l.slice(7));
    return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
}
/** Static URL check for webhook targets; the dispatcher re-checks the resolved address (DNS rebinding). */
function checkWebhookUrl(raw, allowPrivate = false) {
    let u;
    try {
        u = new URL(raw);
    }
    catch {
        return 'invalid URL';
    }
    if (u.username || u.password)
        return 'credentials in URL are not allowed';
    if (allowPrivate)
        return u.protocol === 'http:' || u.protocol === 'https:' ? null : 'only http(s)';
    if (u.protocol !== 'https:')
        return 'only https is allowed';
    const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local'))
        return 'host is not allowed';
    if (isPrivateIp(h))
        return 'private addresses are not allowed';
    return null;
}
