/** Phase 6b (spec 6.19): marketplace rules. Pure and deterministic: used by submission, approval and installation. */
export declare const DANGEROUS_PERMISSIONS: string[];
export interface Review {
    ok: boolean;
    errors: string[];
    compatible: boolean;
    risk: 'low' | 'high';
    manual_review_required: boolean;
    findings: string[];
}
export interface SubmittedModule {
    manifest: unknown;
    handlers_source?: Record<string, string>;
}
/** Automated review: manifest validity, core compatibility, declared permissions, hook names, static scan of handler sources. The real isolation is the sandbox at run time. */
export declare function reviewSubmission(sub: SubmittedModule, coreVersion: string, reservedNames?: string[]): Review;
/** Permissions the school must (re-)accept: all of them at install, only the new ones at update. */
export declare const addedPermissions: (oldPerms: string[], newPerms: string[]) => string[];
export declare const consentCovers: (accepted: unknown, required: string[]) => boolean;
export declare const isUpgrade: (current: string, next: string) => boolean;
export declare function ratingSummary(ratings: number[]): {
    count: number;
    average: number | null;
};
