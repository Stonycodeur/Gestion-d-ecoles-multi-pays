"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isUpgrade = exports.consentCovers = exports.addedPermissions = exports.DANGEROUS_PERMISSIONS = void 0;
exports.reviewSubmission = reviewSubmission;
exports.ratingSummary = ratingSummary;
const semver_ts_1 = require("./semver.js");
const modules_ts_1 = require("./modules.js");
/** Phase 6b (spec 6.19): marketplace rules. Pure and deterministic: used by submission, approval and installation. */
exports.DANGEROUS_PERMISSIONS = ['modules:manage', 'audit:read', 'admins:create', 'marketplace:install', 'inspectors:manage', 'billing:write', 'ministry:send', 'ministry:prepare', 'gps:read', 'gps:configure', 'predictive:read'];
const FORBIDDEN_SOURCE = [/\brequire\b/, /\bimport\b/, /\bprocess\b/, /\beval\b/, /\bFunction\b/, /\bconstructor\b/, /\bglobalThis\b/, /__proto__/, /\bfetch\b/, /\bsetTimeout\b/, /\bsetInterval\b/, /\bWebAssembly\b/];
/** Automated review: manifest validity, core compatibility, declared permissions, hook names, static scan of handler sources. The real isolation is the sandbox at run time. */
function reviewSubmission(sub, coreVersion, reservedNames = []) {
    const errors = (0, modules_ts_1.validateManifest)(sub.manifest);
    const findings = [];
    const m = (sub.manifest ?? {});
    const compatible = !errors.length && (0, semver_ts_1.satisfies)(coreVersion, String(m.core_version));
    if (!errors.length && !compatible)
        errors.push(`incompatible with core ${coreVersion} (requires ${m.core_version})`);
    if (typeof m.name === 'string' && reservedNames.includes(m.name))
        errors.push('name is reserved by a first-party module');
    let risky = false;
    for (const p of (m.permissions ?? [])) {
        if (p === '*' || p.endsWith(':*')) {
            risky = true;
            findings.push(`wildcard permission ${p}`);
        }
        else if (exports.DANGEROUS_PERMISSIONS.includes(p)) {
            risky = true;
            findings.push(`sensitive permission ${p}`);
        }
    }
    const src = sub.handlers_source ?? {};
    for (const [ev, h] of Object.entries((m.hooks ?? {}))) {
        if (!modules_ts_1.HOOK_EVENTS.includes(ev))
            continue;
        if (typeof src[h] !== 'string' || !src[h].trim())
            errors.push(`handler ${h} (hook ${ev}) has no source`);
    }
    for (const [name, code] of Object.entries(src)) {
        if (typeof code !== 'string' || code.length > 20000) {
            errors.push(`handler ${name}: source missing or longer than 20 KB`);
            continue;
        }
        for (const re of FORBIDDEN_SOURCE)
            if (re.test(code)) {
                risky = true;
                findings.push(`handler ${name} uses forbidden construct ${re.source}`);
            }
    }
    const forbidden = findings.some((f) => f.includes('forbidden construct'));
    if (forbidden)
        errors.push('handler source uses forbidden constructs');
    return { ok: !errors.length, errors, compatible, risk: risky ? 'high' : 'low', manual_review_required: risky, findings };
}
/** Permissions the school must (re-)accept: all of them at install, only the new ones at update. */
const addedPermissions = (oldPerms, newPerms) => newPerms.filter((p) => !oldPerms.includes(p));
exports.addedPermissions = addedPermissions;
const consentCovers = (accepted, required) => Array.isArray(accepted) && required.every((p) => accepted.includes(p));
exports.consentCovers = consentCovers;
const isUpgrade = (current, next) => (0, semver_ts_1.compareVersions)(next, current) > 0;
exports.isUpgrade = isUpgrade;
function ratingSummary(ratings) {
    if (ratings.some((r) => !Number.isInteger(r) || r < 1 || r > 5))
        throw new Error('ratings are integers from 1 to 5');
    return { count: ratings.length, average: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null };
}
