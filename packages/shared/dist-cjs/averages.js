"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.subjectAverages = subjectAverages;
exports.generalAverage = generalAverage;
exports.rank = rank;
exports.classStats = classStats;
exports.buildReportCard = buildReportCard;
const grading_ts_1 = require("./grading.js");
/** Subject average over a period: evaluations weighted by their own coefficient, on the 0-100 base. */
function subjectAverages(grades) {
    const by = new Map();
    for (const g of grades) {
        const a = by.get(g.subjectId);
        if (a)
            a.push(g);
        else
            by.set(g.subjectId, [g]);
    }
    const out = {};
    for (const [s, list] of by) {
        const avg = (0, grading_ts_1.weightedAverage100)(list.map((g) => ({ score100: g.normalized, coefficient: g.evaluationCoef })));
        if (avg !== null)
            out[s] = avg;
    }
    return out;
}
/** General average: subject averages weighted by the subject coefficient (default 1). Subjects without grades are ignored. */
function generalAverage(subjectAvgs, subjectCoefs) {
    return (0, grading_ts_1.weightedAverage100)(Object.entries(subjectAvgs).map(([s, a]) => ({ score100: a, coefficient: subjectCoefs[s] ?? 1 })));
}
/** Competition ranking (1, 2, 2, 4); averages compared at 2 decimals so display ties rank together. */
function rank(rows) {
    const scored = rows.filter((r) => r.avg !== null).map((r) => ({ r, k: Math.round(r.avg * 100) })).sort((a, b) => b.k - a.k);
    const ranks = new Map();
    scored.forEach((x, i) => ranks.set(x.r.id, i > 0 && scored[i - 1].k === x.k ? ranks.get(scored[i - 1].r.id) : i + 1));
    return rows.map((r) => ({ ...r, rank: ranks.get(r.id) ?? null }));
}
function classStats(avgs) {
    if (!avgs.length)
        return null;
    return { min: Math.min(...avgs), max: Math.max(...avgs), mean: avgs.reduce((a, b) => a + b, 0) / avgs.length };
}
/** Report card content, every value shown in the student's active scale. */
function buildReportCard(p) {
    const subj = subjectAverages(p.grades);
    const gen = generalAverage(subj, p.subjectCoefs);
    return {
        lines: Object.entries(subj).map(([subjectId, a]) => ({ subjectId, coefficient: p.subjectCoefs[subjectId] ?? 1, average: (0, grading_ts_1.display)(a, p.scale, p.locale, p.colors) })),
        general: gen === null ? null : (0, grading_ts_1.display)(gen, p.scale, p.locale, p.colors),
        rank: p.rank ?? null, classSize: p.classSize ?? 0,
    };
}
