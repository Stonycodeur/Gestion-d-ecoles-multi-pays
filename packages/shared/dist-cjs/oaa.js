"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_OAA_THRESHOLDS = exports.DEFAULT_OAA_WEIGHTS = void 0;
exports.computeOaa = computeOaa;
exports.oaaAlert = oaaAlert;
exports.DEFAULT_OAA_WEIGHTS = { academic: 1.0, physical: 1.0, adaptability: 1.0, social_contribution: 0.5 };
exports.DEFAULT_OAA_THRESHOLDS = { warning: 50, penalty: 40 }; // % of scale max
/** (A*wA + P*wP + Ad*wAd + S*wS) / sum(weights), on the 0-100 base, rounded to an integer. */
function computeOaa(axes, weights = exports.DEFAULT_OAA_WEIGHTS) {
    const keys = Object.keys(weights);
    for (const k of keys) {
        if (axes[k] < 0 || axes[k] > 100)
            throw new RangeError(`Axis ${k} must be within 0-100`);
    }
    const sum = keys.reduce((a, k) => a + weights[k], 0);
    if (sum <= 0)
        throw new RangeError('Sum of weights must be > 0');
    return Math.round(keys.reduce((a, k) => a + axes[k] * weights[k], 0) / sum);
}
function oaaAlert(score100, t = exports.DEFAULT_OAA_THRESHOLDS) {
    if (score100 < t.penalty)
        return 'penalty';
    if (score100 < t.warning)
        return 'warning';
    return 'ok';
}
