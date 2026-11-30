"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_REMINDER_RULE = void 0;
exports.minorDigits = minorDigits;
exports.toMinor = toMinor;
exports.fromMinor = fromMinor;
exports.formatMoney = formatMoney;
exports.applyDiscounts = applyDiscounts;
exports.splitInstallments = splitInstallments;
exports.allocatePayment = allocatePayment;
exports.invoiceStatus = invoiceStatus;
exports.remindersDue = remindersDue;
exports.signWebhook = signWebhook;
exports.verifyWebhook = verifyWebhook;
exports.reconcile = reconcile;
exports.recoveryStats = recoveryStats;
const node_crypto_1 = require("node:crypto");
/** Money is always integer MINOR units (centimes). The number of decimals of a currency comes from ICU (XAF/XOF: 0, EUR/USD: 2),
 *  never from a hard-coded country rule. */
function minorDigits(currency) {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}
function toMinor(amount, currency) {
    if (!Number.isFinite(amount) || amount < 0)
        throw new RangeError('Amount must be a non-negative number');
    return Math.round(amount * 10 ** minorDigits(currency));
}
function fromMinor(minor, currency) { return minor / 10 ** minorDigits(currency); }
function formatMoney(minor, currency, locale = 'fr') {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(fromMinor(minor, currency));
}
function applyDiscounts(baseMinor, discounts) {
    if (!Number.isInteger(baseMinor) || baseMinor < 0)
        throw new RangeError('Base must be a non-negative integer (minor units)');
    let discount = 0;
    for (const d of discounts) {
        if (d.value < 0)
            throw new RangeError('Discount cannot be negative');
        if (d.type === 'percent') {
            if (d.value > 100)
                throw new RangeError('Percent discount over 100');
            discount += Math.round(baseMinor * d.value / 100);
        }
        else
            discount += Math.round(d.value);
    }
    discount = Math.min(discount, baseMinor);
    return { discountMinor: discount, netMinor: baseMinor - discount };
}
function addMonths(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}
/** Splits a total into `count` installments, monthly by default. The sum is exact: the remainder goes to the first installments. */
function splitInstallments(totalMinor, count, firstDue, everyMonths = 1) {
    if (!Number.isInteger(totalMinor) || totalMinor < 0)
        throw new RangeError('Total must be a non-negative integer');
    if (!Number.isInteger(count) || count < 1 || count > 36)
        throw new RangeError('Installment count must be 1..36');
    const base = Math.floor(totalMinor / count);
    let rest = totalMinor - base * count;
    return Array.from({ length: count }, (_, i) => {
        const extra = rest > 0 ? 1 : 0;
        rest -= extra;
        return { seq: i + 1, due_on: addMonths(firstDue, i * everyMonths), amount_minor: base + extra };
    });
}
/** Allocates a payment to the oldest unpaid installments first. */
function allocatePayment(installments, amountMinor) {
    if (!Number.isInteger(amountMinor) || amountMinor <= 0)
        throw new RangeError('Payment must be a positive integer');
    let left = amountMinor;
    const allocations = [];
    for (const i of [...installments].sort((a, b) => a.seq - b.seq)) {
        const open = i.amount_minor - (i.paid_minor ?? 0);
        if (open <= 0 || left <= 0)
            continue;
        const take = Math.min(open, left);
        allocations.push({ seq: i.seq, amount_minor: take });
        left -= take;
    }
    return { allocations, unallocated: left };
}
function invoiceStatus(installments, today, cancelled = false) {
    if (cancelled)
        return 'cancelled';
    const total = installments.reduce((a, i) => a + i.amount_minor, 0), paid = installments.reduce((a, i) => a + Math.min(i.paid_minor ?? 0, i.amount_minor), 0);
    if (total > 0 && paid >= total)
        return 'paid';
    if (installments.some((i) => (i.paid_minor ?? 0) < i.amount_minor && i.due_on < today))
        return 'overdue';
    return paid > 0 ? 'partial' : 'open';
}
exports.DEFAULT_REMINDER_RULE = { daysBefore: [3], daysAfter: [1, 7, 15] };
const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
/** Reminders due TODAY for unpaid installments (exact day offsets, so a daily job never sends the same one twice). */
function remindersDue(installments, today, rule = exports.DEFAULT_REMINDER_RULE) {
    const out = [];
    for (const i of installments) {
        const open = i.amount_minor - (i.paid_minor ?? 0);
        if (open <= 0)
            continue;
        const d = dayDiff(i.due_on, today); // > 0: due in d days ; < 0: overdue
        if (d > 0 && rule.daysBefore.includes(d))
            out.push({ seq: i.seq, kind: 'before', days: d, open_minor: open });
        if (d < 0 && rule.daysAfter.includes(-d))
            out.push({ seq: i.seq, kind: 'after', days: -d, open_minor: open });
    }
    return out;
}
/** Signed outgoing/incoming webhooks: HMAC-SHA256 over `${timestamp}.${body}`. */
function signWebhook(secret, timestamp, body) {
    return (0, node_crypto_1.createHmac)('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}
function verifyWebhook(secret, timestamp, body, signature, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
    if (!Number.isFinite(timestamp) || Math.abs(nowSec - timestamp) > toleranceSec)
        return false;
    if (!/^[0-9a-f]{64}$/i.test(signature))
        return false; // Buffer.from(.., 'hex') silently truncates invalid input
    const expected = Buffer.from(signWebhook(secret, timestamp, body), 'hex'), given = Buffer.from(signature, 'hex');
    return given.length === expected.length && (0, node_crypto_1.timingSafeEqual)(given, expected);
}
/** Bank statement vs recorded payments. Only `succeeded` payments are expected on the statement. */
function reconcile(bank, booked) {
    const ok = booked.filter((p) => p.status === 'succeeded');
    const byRef = new Map(ok.map((p) => [p.provider_ref, p]));
    const matched = [], amountMismatch = [], missingInBooks = [];
    for (const l of bank) {
        const p = byRef.get(l.ref);
        if (!p) {
            missingInBooks.push(l.ref);
            continue;
        }
        if (p.amount_minor !== l.amount_minor)
            amountMismatch.push({ ref: l.ref, bank: l.amount_minor, booked: p.amount_minor });
        else
            matched.push(l.ref);
    }
    const bankRefs = new Set(bank.map((l) => l.ref));
    return { matched, amountMismatch, missingInBooks, missingInBank: ok.filter((p) => !bankRefs.has(p.provider_ref)).map((p) => p.provider_ref) };
}
function recoveryStats(invoices) {
    const live = invoices.filter((i) => i.status !== 'cancelled');
    const billed = live.reduce((a, i) => a + i.net_minor, 0), collected = live.reduce((a, i) => a + Math.min(i.paid_minor, i.net_minor), 0);
    return { billed, collected, outstanding: billed - collected, rate: billed ? Math.round((collected / billed) * 1000) / 10 : 100,
        overdue_count: live.filter((i) => i.status === 'overdue').length };
}
