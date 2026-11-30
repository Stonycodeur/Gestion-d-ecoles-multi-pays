export type Triple = [number, number, number];
export declare function parseVersion(v: string): Triple;
export declare function compareVersions(a: string, b: string): number;
export declare function isValidRange(range: string): boolean;
/** Supports: >=, >, <=, <, =, ^ and space-separated AND. Enough for core_version ranges. */
export declare function satisfies(version: string, range: string): boolean;
