/** Parent GPS tracking rules (spec 10): revocable consent with time window, geofencing, retention. Pure and testable. */
export interface ConsentWindow {
    days: number[];
    start: string;
    end: string;
    timezone: string;
}
/** True when tracking is allowed at `ms`. A window may cross midnight (22:00 -> 06:00): the weekday of the START applies. */
export declare function inWindow(w: ConsentWindow, ms: number): boolean;
export interface Consent {
    granted: boolean;
    revoked_at?: string | null;
    window: ConsentWindow;
}
export declare function trackingAllowed(c: Consent | null | undefined, ms: number): {
    allowed: boolean;
    reason: string;
};
export declare function haversineM(a: {
    lat: number;
    lng: number;
}, b: {
    lat: number;
    lng: number;
}): number;
export interface Position {
    lat: number;
    lng: number;
    accuracy_m: number;
    at_ms: number;
}
export interface PositionPolicy {
    maxAccuracyM: number;
    maxAgeSec: number;
    maxFutureSec: number;
}
export declare const DEFAULT_POSITION_POLICY: PositionPolicy;
/** Rejects invalid coordinates, imprecise fixes (they would trigger false geofence events) and stale/future timestamps. */
export declare function acceptPosition(p: Position, nowMs: number, policy?: PositionPolicy): {
    ok: boolean;
    reason?: string;
};
export interface Geofence {
    id: string;
    kind: 'school' | 'home' | 'safe';
    lat: number;
    lng: number;
    radius_m: number;
    expected_in_window?: boolean;
}
export interface GeoState {
    inside: string[];
    out_of_zone: boolean;
}
export interface GeoEvent {
    type: 'arrival' | 'exit' | 'out_of_zone';
    geofence_id?: string;
}
/** Transition-based: an event is produced once when the state changes (no notification storm while the child stays inside). */
export declare function evaluateGeofences(prev: GeoState, pos: Position, fences: Geofence[], windowActive: boolean): {
    state: GeoState;
    events: GeoEvent[];
};
export declare function purgeCutoff(nowMs: number, retentionDays: number): number;
/** Reporting interval requested from the student's app: 30 s in school mode (spec 10), slower otherwise, none without consent. */
export declare function reportIntervalSec(mode: 'school' | 'outside' | 'off', schoolSec?: number, outsideSec?: number): number | null;
