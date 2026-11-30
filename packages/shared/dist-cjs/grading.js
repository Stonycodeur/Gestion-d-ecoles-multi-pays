"use strict";
// Grading engine: pure functions, no country-specific rule inside.
// Everything comes from a GradingScale (data), see infra/sql/030_seed_countries.sql.
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_COLOR_BANDS = void 0;
exports.roundBy = roundBy;
exports.findBand = findBand;
exports.toNormalized = toNormalized;
exports.colorForPct = colorForPct;
exports.display = display;
exports.thresholdInScale = thresholdInScale;
exports.weightedAverage100 = weightedAverage100;
exports.storeGrade = storeGrade;
/** Default colors, identical for every scale, overridable per school (spec 3 bis). */
exports.DEFAULT_COLOR_BANDS = [
    { minPct: 81, color: 'green', name: 'vert' },
    { minPct: 61, color: 'blue', name: 'bleu' },
    { minPct: 41, color: 'yellow', name: 'jaune' },
    { minPct: 21, color: 'orange', name: 'orange' },
    { minPct: 0, color: 'red', name: 'rouge' },
];
function roundBy(value, rule, decimals = 2) {
    switch (rule) {
        case 'integer': return Math.round(value);
        case 'tenth': return Math.round(value * 10) / 10;
        case 'quarter': return Math.round(value * 4) / 4;
        case 'half': return Math.round(value * 2) / 2;
        default: {
            const f = 10 ** decimals;
            return Math.round(value * f) / f;
        }
    }
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function findBand(score100, scale) {
    const s = Math.round(score100);
    const exact = scale.bands.find((b) => s >= b.min && s <= b.max);
    if (exact)
        return exact;
    // Out of every band (e.g. 0 with the letters model): nearest lowest band.
    const sorted = [...scale.bands].sort((a, b) => a.min - b.min);
    return s < (sorted[0]?.min ?? 0) ? sorted[0] : sorted[sorted.length - 1];
}
/** Value entered in a scale (number, or band label) -> normalized 0-100. */
function toNormalized(input, scale) {
    if (typeof input === 'string') {
        const band = scale.bands.find((b) => b.label === input);
        if (!band)
            throw new Error(`Unknown grade label "${input}" for scale ${scale.code}`);
        return (band.min + band.max) / 2;
    }
    if (input < scale.min || input > scale.max) {
        throw new RangeError(`Grade ${input} outside ${scale.min}-${scale.max} (${scale.code})`);
    }
    return ((input - scale.min) / (scale.max - scale.min)) * 100;
}
function colorForPct(pct, colors = exports.DEFAULT_COLOR_BANDS) {
    const sorted = [...colors].sort((a, b) => b.minPct - a.minPct);
    return (sorted.find((c) => pct >= c.minPct) ?? sorted[sorted.length - 1]).color;
}
function fmt(n, decimals, locale) {
    const s = n.toFixed(decimals).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m));
    return locale.startsWith('fr') ? s.replace('.', ',') : s;
}
/** Normalized 0-100 -> display in the active scale. */
function display(score100, scale, locale = 'fr', colors = exports.DEFAULT_COLOR_BANDS) {
    const score = clamp(score100, 0, 100);
    const band = scale.bands.length ? findBand(score, scale) : undefined;
    const color = band?.color ?? colorForPct(score, colors);
    if (scale.type === 'letter') {
        return { label: band?.label, text: band?.label ?? '', color, mention: band?.mention,
            passed: score >= (scale.passMark / scale.max) * 100 };
    }
    const raw = scale.min + (score / 100) * (scale.max - scale.min);
    const value = roundBy(raw, scale.rounding, scale.decimals);
    return {
        value, label: band?.label,
        text: `${fmt(value, scale.decimals, locale)}/${fmt(scale.max, 0, locale)}`,
        color, mention: band?.mention, passed: value >= scale.passMark,
    };
}
/** Thresholds are stored as a % of the scale maximum, shown in the local scale. */
function thresholdInScale(pct, scale) {
    return scale.min + (pct / 100) * (scale.max - scale.min);
}
/** Weighted average computed on the normalized base, so mixed scales stay comparable. */
function weightedAverage100(grades) {
    const total = grades.reduce((a, g) => a + g.coefficient, 0);
    if (total <= 0)
        return null;
    return grades.reduce((a, g) => a + g.score100 * g.coefficient, 0) / total;
}
function storeGrade(input, scale) {
    return { rawValue: input, scaleCode: scale.code, normalized: toNormalized(input, scale) };
}
