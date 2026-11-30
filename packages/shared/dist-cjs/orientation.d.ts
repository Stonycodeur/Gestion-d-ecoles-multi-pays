/** Phase 6a: pure rules for internships, online applications, exam fiche (BEPC/Brevet/CEP/…) and public statistics. No country rule is hard-coded: everything comes from configuration. */
export type InternshipStatus = 'requested' | 'approved' | 'rejected' | 'in_progress' | 'report_submitted' | 'completed' | 'cancelled';
export type InternshipActor = 'student' | 'staff';
/** Whether `actor` may move an internship from `from` to `to`. */
export declare function canTransitionInternship(from: InternshipStatus, to: InternshipStatus, actor: InternshipActor): boolean;
export declare function internshipDays(startOn: string, endOn: string): number;
export interface ApplicationInput {
    first_name?: unknown;
    last_name?: unknown;
    birth_date?: unknown;
    level_code?: unknown;
    guardian_name?: unknown;
    guardian_email?: unknown;
    guardian_phone?: unknown;
    message?: unknown;
    consent?: unknown;
    website?: unknown;
}
export interface ApplicationClean {
    first_name: string;
    last_name: string;
    birth_date: string | null;
    level_code: string;
    guardian_name: string;
    guardian_email: string | null;
    guardian_phone: string | null;
    message: string | null;
}
/** Validates a public enrolment request. Returns either the cleaned data or the list of field errors; a filled honeypot is reported as `spam`. */
export declare function validateApplication(i: ApplicationInput, levels: string[], now?: number): {
    ok: true;
    data: ApplicationClean;
} | {
    ok: false;
    errors: string[];
    spam?: boolean;
};
export interface ExamFicheConfig {
    exam_code: string;
    continuous_weight: number;
    exam_weight: number;
    pass_pct: number;
    components: {
        subject_code: string;
        coefficient: number;
    }[];
    mentions?: {
        label: string;
        min_pct: number;
    }[];
}
export interface PctMark {
    subject_code: string;
    pct: number;
}
export interface ExamFiche {
    exam_code: string;
    continuous_pct: number | null;
    exam_pct: number | null;
    projected_pct: number | null;
    admitted: boolean | null;
    mention: string | null;
    missing_continuous: string[];
    missing_exam: string[];
    subjects: {
        subject_code: string;
        coefficient: number;
        continuous_pct: number | null;
        exam_pct: number | null;
        combined_pct: number | null;
    }[];
}
export declare function validateFicheConfig(c: ExamFicheConfig): string[];
/** Projects an exam result from the continuous assessment and (partial) exam marks. Until the exam marks exist, the continuous average alone is the projection (marked by exam_pct = null). */
export declare function computeExamFiche(cfg: ExamFicheConfig, continuous: PctMark[], exam: PctMark[]): ExamFiche;
/** Success rate in % (one decimal) for exam candidates; null when nobody sat the exam. Publication needs a minimum cohort to avoid identifying pupils. */
export declare function successRate(passed: number, candidates: number): number | null;
export declare function publicStat(value: number, minCohort: number, cohort: number): number | null;
