"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ModuleRegistry = exports.MemoryEnablementStore = exports.HOOK_EVENTS = void 0;
exports.validateManifest = validateManifest;
const semver_ts_1 = require("./semver.js");
const semver_ts_2 = require("./semver.js");
exports.HOOK_EVENTS = [
    'onStudentCreated', 'onGradeSubmitted', 'onExamCompleted',
    'onAbsenceRecorded', 'onPaymentConfirmed', 'onGameCompleted',
];
function validateManifest(m) {
    const errors = [];
    if (typeof m !== 'object' || m === null)
        return ['manifest must be an object'];
    const x = m;
    if (typeof x.name !== 'string' || !/^module-[a-z0-9-]+$/.test(x.name))
        errors.push('name must match module-[a-z0-9-]+');
    if (typeof x.version !== 'string')
        errors.push('version required');
    else {
        try {
            (0, semver_ts_2.parseVersion)(x.version);
        }
        catch {
            errors.push('version must be semver x.y.z');
        }
    }
    if (typeof x.core_version !== 'string' || !(0, semver_ts_1.isValidRange)(x.core_version))
        errors.push('core_version must be a valid range');
    if (typeof x.description !== 'string' || !x.description)
        errors.push('description required');
    if (!Array.isArray(x.permissions) || !x.permissions.every((p) => typeof p === 'string' && /^[a-z_]+:[a-z_*]+$/.test(p))) {
        errors.push('permissions must be strings like "module:action"');
    }
    if (x.hooks !== undefined) {
        if (typeof x.hooks !== 'object' || x.hooks === null)
            errors.push('hooks must be an object');
        else
            for (const [ev, h] of Object.entries(x.hooks)) {
                if (!exports.HOOK_EVENTS.includes(ev))
                    errors.push(`unknown hook event ${ev}`);
                if (typeof h !== 'string' || !h)
                    errors.push(`hook ${ev} must name a handler`);
            }
    }
    if (x.config_schema !== undefined && (typeof x.config_schema !== 'object' || x.config_schema === null))
        errors.push('config_schema must be an object');
    return errors;
}
class MemoryEnablementStore {
    m = new Map();
    get(t, n) { return this.m.get(`${t}|${n}`); }
    set(t, n, v) { this.m.set(`${t}|${n}`, v); }
    listEnabled(t) {
        return [...this.m.entries()].filter(([k, v]) => k.startsWith(`${t}|`) && v.enabled).map(([k]) => k.split('|')[1]);
    }
}
exports.MemoryEnablementStore = MemoryEnablementStore;
/**
 * Module Registry (spec 4.4). Adding a module = register(manifest, handlers) + enable(tenant).
 * The core never imports a module directly.
 */
class ModuleRegistry {
    modules = new Map();
    coreVersion;
    store;
    constructor(coreVersion, store = new MemoryEnablementStore()) {
        this.coreVersion = coreVersion;
        this.store = store;
    }
    register(manifest, handlers = {}) {
        const errs = validateManifest(manifest);
        if (errs.length)
            throw new Error(`Invalid manifest: ${errs.join('; ')}`);
        if (!(0, semver_ts_1.satisfies)(this.coreVersion, manifest.core_version)) {
            throw new Error(`${manifest.name} requires core ${manifest.core_version}, running ${this.coreVersion}`);
        }
        for (const h of Object.values(manifest.hooks ?? {})) {
            if (h && typeof handlers[h] !== 'function')
                throw new Error(`${manifest.name}: missing handler ${h}`);
        }
        this.modules.set(manifest.name, { manifest, handlers });
    }
    unregister(name) { this.modules.delete(name); }
    has(name) { return this.modules.has(name); }
    list() { return [...this.modules.values()].map((m) => m.manifest); }
    enable(tenantId, name, config = {}) {
        const m = this.modules.get(name);
        if (!m)
            throw new Error(`Unknown module ${name}`);
        this.store.set(tenantId, name, { enabled: true, config: { ...(m.manifest.config_schema ?? {}), ...config } });
    }
    disable(tenantId, name) {
        const cur = this.store.get(tenantId, name);
        this.store.set(tenantId, name, { enabled: false, config: cur?.config ?? {} });
    }
    isEnabled(tenantId, name) { return this.store.get(tenantId, name)?.enabled === true; }
    config(tenantId, name) { return this.store.get(tenantId, name)?.config ?? {}; }
    /** What the mobile app calls to show/hide screens. */
    activeFor(tenantId) {
        return this.store.listEnabled(tenantId)
            .map((n) => this.modules.get(n)?.manifest)
            .filter((m) => !!m)
            .map((m) => ({ name: m.name, version: m.version, permissions: m.permissions, mobile_screens: m.mobile_screens ?? [] }));
    }
    /** Runs hooks of enabled modules only; one failing module never blocks the others. */
    async emit(tenantId, event, payload, exclude = []) {
        const out = [];
        for (const [name, { manifest, handlers }] of this.modules) {
            if (exclude.includes(name))
                continue;
            const handlerName = manifest.hooks?.[event];
            if (!handlerName || !this.isEnabled(tenantId, name))
                continue;
            try {
                out.push({ module: name, ok: true, value: await handlers[handlerName](payload, { tenantId, config: this.config(tenantId, name) }) });
            }
            catch (e) {
                out.push({ module: name, ok: false, error: e instanceof Error ? e.message : String(e) });
            }
        }
        return out;
    }
    /** Runs the hook of ONE module (when enabled). Used by core services that feed a module its own payload. */
    async emitTo(tenantId, event, moduleName, payload) {
        const m = this.modules.get(moduleName);
        const handlerName = m?.manifest.hooks?.[event];
        if (!m || !handlerName || !this.isEnabled(tenantId, moduleName))
            return null;
        try {
            return { module: moduleName, ok: true, value: await m.handlers[handlerName](payload, { tenantId, config: this.config(tenantId, moduleName) }) };
        }
        catch (e) {
            return { module: moduleName, ok: false, error: e instanceof Error ? e.message : String(e) };
        }
    }
}
exports.ModuleRegistry = ModuleRegistry;
