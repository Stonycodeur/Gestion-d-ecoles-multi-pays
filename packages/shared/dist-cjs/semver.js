"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseVersion = parseVersion;
exports.compareVersions = compareVersions;
exports.isValidRange = isValidRange;
exports.satisfies = satisfies;
function parseVersion(v) {
    const m = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(v.trim());
    if (!m)
        throw new Error(`Invalid version "${v}"`);
    return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function compareVersions(a, b) {
    const x = parseVersion(a), y = parseVersion(b);
    for (let i = 0; i < 3; i++)
        if (x[i] !== y[i])
            return x[i] < y[i] ? -1 : 1;
    return 0;
}
const COMPARATOR = /^(>=|<=|>|<|=|\^)?(\d+\.\d+\.\d+)$/;
function isValidRange(range) {
    const parts = range.trim().split(/\s+/).filter(Boolean);
    return parts.length > 0 && parts.every((p) => COMPARATOR.test(p));
}
/** Supports: >=, >, <=, <, =, ^ and space-separated AND. Enough for core_version ranges. */
function satisfies(version, range) {
    if (!isValidRange(range))
        throw new Error(`Invalid range "${range}"`);
    return range.trim().split(/\s+/).every((part) => {
        const m = COMPARATOR.exec(part);
        const op = m[1] ?? '=', target = m[2];
        const c = compareVersions(version, target);
        switch (op) {
            case '>=': return c >= 0;
            case '>': return c > 0;
            case '<=': return c <= 0;
            case '<': return c < 0;
            case '^': {
                const [maj, min] = parseVersion(target);
                const upper = maj > 0 ? `${maj + 1}.0.0` : `0.${min + 1}.0`;
                return c >= 0 && compareVersions(version, upper) < 0;
            }
            default: return c === 0;
        }
    });
}
