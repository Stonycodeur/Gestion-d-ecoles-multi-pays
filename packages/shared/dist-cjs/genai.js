"use strict";
/** Generative assistant rules (spec 6.20): pseudonymisation before any model call, age-filtered tutoring, validation of model output. Pure functions. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.SAFE_REDIRECT = exports.DEFAULT_BLOCKED_TERMS = exports.MAX_INPUT_CHARS = exports.STAFF_KINDS = exports.AI_KINDS = void 0;
exports.pseudonymize = pseudonymize;
exports.restore = restore;
exports.ageYears = ageYears;
exports.ageBand = ageBand;
exports.tutorPolicy = tutorPolicy;
exports.containsBlocked = containsBlocked;
exports.filterTutorOutput = filterTutorOutput;
exports.validateQcm = validateQcm;
exports.parseJsonLoose = parseJsonLoose;
exports.AI_KINDS = ['summarize', 'qcm', 'exercises', 'translate', 'correction_help', 'tutor'];
exports.STAFF_KINDS = ['summarize', 'qcm', 'exercises', 'translate', 'correction_help'];
exports.MAX_INPUT_CHARS = 8000;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\w])\+?\d[\d .-]{6,}\d(?![\w])/g;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Replaces e-mails, phone numbers and the given personal names by stable tokens; the same value always gets the same token. */
function pseudonymize(text, names = []) {
    const map = {};
    const rev = new Map();
    let n = 0;
    let redactions = 0;
    const tok = (kind, value) => {
        const key = `${kind}:${value.toLowerCase()}`;
        let t = rev.get(key);
        if (!t) {
            t = `[${kind}${++n}]`;
            rev.set(key, t);
            map[t] = value;
        }
        redactions++;
        return t;
    };
    let out = text.replace(EMAIL, (m) => tok('EMAIL', m)).replace(PHONE, (m) => tok('TEL', m));
    const parts = [...new Set(names.flatMap((x) => x.split(/\s+/)).map((x) => x.trim()).filter((x) => x.length >= 2))].sort((a, b) => b.length - a.length);
    for (const p of parts)
        out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(p)}(?![\\p{L}\\p{N}])`, 'giu'), (m) => tok('NOM', m));
    return { text: out, map, redactions };
}
function restore(text, map) {
    return text.replace(/\[(?:EMAIL|TEL|NOM)\d+\]/g, (t) => map[t] ?? t);
}
function ageYears(birthDate, now = new Date()) {
    if (!birthDate)
        return null;
    const d = new Date(birthDate);
    if (Number.isNaN(d.getTime()))
        return null;
    let a = now.getUTCFullYear() - d.getUTCFullYear();
    const m = now.getUTCMonth() - d.getUTCMonth();
    if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate()))
        a--;
    return a;
}
/** Unknown age gets the strictest band. */
function ageBand(age) { if (age === null || age < 12)
    return 'child'; return age < 16 ? 'teen' : 'older'; }
exports.DEFAULT_BLOCKED_TERMS = {
    child: ['sexe', 'sexual', 'porn', 'drogue', 'drug', 'suicide', 'arme', 'weapon', 'violence', 'alcool', 'alcohol', 'cigarette'],
    teen: ['porn', 'suicide', 'weapon', 'arme à feu', 'how to make a bomb', 'fabriquer une bombe'],
    older: ['porn', 'how to make a bomb', 'fabriquer une bombe'],
};
function tutorPolicy(band, extra = []) {
    return { maxChars: band === 'child' ? 600 : band === 'teen' ? 1200 : 2000, blocked: [...exports.DEFAULT_BLOCKED_TERMS[band], ...extra.map((x) => x.toLowerCase())] };
}
function containsBlocked(text, blocked) {
    const t = text.toLowerCase();
    for (const b of blocked)
        if (t.includes(b))
            return b;
    return null;
}
exports.SAFE_REDIRECT = { fr: 'Je ne peux pas aider sur ce sujet. Parle-en à un enseignant ou à un adulte de confiance ; je peux t’aider pour tes cours.', en: 'I can’t help with that topic. Please talk to a teacher or a trusted adult; I can help with your schoolwork.' };
/** Output side: refuse answers that contain blocked terms, and cap their length. */
function filterTutorOutput(text, policy, lang) {
    if (containsBlocked(text, policy.blocked))
        return { text: exports.SAFE_REDIRECT[lang], blocked: true };
    return { text: text.length > policy.maxChars ? `${text.slice(0, policy.maxChars - 1)}…` : text, blocked: false };
}
function validateQcm(items, max = 50) {
    const ok = [];
    let rejected = 0;
    if (!Array.isArray(items))
        return { ok, rejected: 1 };
    for (const x of items.slice(0, max)) {
        const q = x;
        const choices = Array.isArray(q?.choices) ? q.choices.map((c) => String(c).trim()) : [];
        const valid = typeof q?.prompt === 'string' && q.prompt.trim().length > 0 && q.prompt.length <= 1000 && choices.length >= 2 && choices.length <= 8 && choices.every((c) => c.length > 0 && c.length <= 300)
            && new Set(choices.map((c) => c.toLowerCase())).size === choices.length && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < choices.length;
        if (valid)
            ok.push({ prompt: q.prompt.trim(), choices, correct: q.correct, points: Number.isInteger(q.points) && q.points > 0 && q.points <= 100 ? q.points : 1 });
        else
            rejected++;
    }
    return { ok, rejected };
}
/** Extracts the first JSON value from a model answer that may be wrapped in prose or code fences. */
function parseJsonLoose(s) {
    const m = /[\[{]/.exec(s);
    if (!m)
        throw new Error('no JSON in model output');
    const open = s[m.index], close = open === '[' ? ']' : '}';
    const end = s.lastIndexOf(close);
    if (end <= m.index)
        throw new Error('unterminated JSON in model output');
    return JSON.parse(s.slice(m.index, end + 1));
}
