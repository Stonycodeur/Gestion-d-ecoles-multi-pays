/** Generative assistant rules (spec 6.20): pseudonymisation before any model call, age-filtered tutoring, validation of model output. Pure functions. */
export declare const AI_KINDS: readonly ['summarize', 'qcm', 'exercises', 'translate', 'correction_help', 'tutor'];
export type AiKind = (typeof AI_KINDS)[number];
export declare const STAFF_KINDS: readonly AiKind[];
export declare const MAX_INPUT_CHARS = 8000;
export interface Pseudonymised {
    text: string;
    map: Record<string, string>;
    redactions: number;
}
/** Replaces e-mails, phone numbers and the given personal names by stable tokens; the same value always gets the same token. */
export declare function pseudonymize(text: string, names?: string[]): Pseudonymised;
export declare function restore(text: string, map: Record<string, string>): string;
export type AgeBand = 'child' | 'teen' | 'older';
export declare function ageYears(birthDate: string | null | undefined, now?: Date): number | null;
/** Unknown age gets the strictest band. */
export declare function ageBand(age: number | null): AgeBand;
export interface TutorPolicy {
    maxChars: number;
    blocked: string[];
}
export declare const DEFAULT_BLOCKED_TERMS: Record<AgeBand, string[]>;
export declare function tutorPolicy(band: AgeBand, extra?: string[]): TutorPolicy;
export declare function containsBlocked(text: string, blocked: string[]): string | null;
export declare const SAFE_REDIRECT: {
    fr: string;
    en: string;
};
/** Output side: refuse answers that contain blocked terms, and cap their length. */
export declare function filterTutorOutput(text: string, policy: TutorPolicy, lang: 'fr' | 'en'): {
    text: string;
    blocked: boolean;
};
export interface QcmItem {
    prompt: string;
    choices: string[];
    correct: number;
    points: number;
}
export declare function validateQcm(items: unknown, max?: number): {
    ok: QcmItem[];
    rejected: number;
};
/** Extracts the first JSON value from a model answer that may be wrapped in prose or code fences. */
export declare function parseJsonLoose(s: string): unknown;
