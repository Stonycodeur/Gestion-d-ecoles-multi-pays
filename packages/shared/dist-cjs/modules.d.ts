export declare const HOOK_EVENTS: readonly ['onStudentCreated', 'onGradeSubmitted', 'onExamCompleted', 'onAbsenceRecorded', 'onPaymentConfirmed', 'onGameCompleted'];
export type HookEvent = (typeof HOOK_EVENTS)[number];
export interface ModuleManifest {
    name: string;
    version: string;
    core_version: string;
    description: string;
    permissions: string[];
    hooks?: Partial<Record<HookEvent, string>>;
    config_schema?: Record<string, unknown>;
    /** Mobile screens exposed when the module is active for the tenant. */
    mobile_screens?: string[];
    /** Path of the compiled entry (exports `handlers`), relative to the module folder. */
    entry?: string;
}
export declare function validateManifest(m: unknown): string[];
export type HookHandler = (payload: any, ctx: {
    tenantId: string;
    config: Record<string, unknown>;
}) => unknown | Promise<unknown>;
export interface EnablementStore {
    get(tenantId: string, name: string): {
        enabled: boolean;
        config: Record<string, unknown>;
    } | undefined;
    set(tenantId: string, name: string, v: {
        enabled: boolean;
        config: Record<string, unknown>;
    }): void;
    listEnabled(tenantId: string): string[];
}
export declare class MemoryEnablementStore implements EnablementStore {
    private m;
    get(t: string, n: string): {
        enabled: boolean;
        config: Record<string, unknown>;
    } | undefined;
    set(t: string, n: string, v: {
        enabled: boolean;
        config: Record<string, unknown>;
    }): void;
    listEnabled(t: string): string[];
}
export interface HookResult {
    module: string;
    ok: boolean;
    value?: unknown;
    error?: string;
}
/**
 * Module Registry (spec 4.4). Adding a module = register(manifest, handlers) + enable(tenant).
 * The core never imports a module directly.
 */
export declare class ModuleRegistry {
    private modules;
    private readonly coreVersion;
    private readonly store;
    constructor(coreVersion: string, store?: EnablementStore);
    register(manifest: ModuleManifest, handlers?: Record<string, HookHandler>): void;
    unregister(name: string): void;
    has(name: string): boolean;
    list(): ModuleManifest[];
    enable(tenantId: string, name: string, config?: Record<string, unknown>): void;
    disable(tenantId: string, name: string): void;
    isEnabled(tenantId: string, name: string): boolean;
    config(tenantId: string, name: string): Record<string, unknown>;
    /** What the mobile app calls to show/hide screens. */
    activeFor(tenantId: string): {
        name: string;
        version: string;
        permissions: string[];
        mobile_screens: string[];
    }[];
    /** Runs hooks of enabled modules only; one failing module never blocks the others. */
    emit(tenantId: string, event: HookEvent, payload: unknown, exclude?: string[]): Promise<HookResult[]>;
    /** Runs the hook of ONE module (when enabled). Used by core services that feed a module its own payload. */
    emitTo(tenantId: string, event: HookEvent, moduleName: string, payload: unknown): Promise<HookResult | null>;
}
