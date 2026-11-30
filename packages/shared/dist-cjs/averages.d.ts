import type { GradingScale, Displayed, ColorBand } from './grading.ts';
export interface GradeIn {
    subjectId: string;
    evaluationCoef: number;
    normalized: number;
}
/** Subject average over a period: evaluations weighted by their own coefficient, on the 0-100 base. */
export declare function subjectAverages(grades: GradeIn[]): Record<string, number>;
/** General average: subject averages weighted by the subject coefficient (default 1). Subjects without grades are ignored. */
export declare function generalAverage(subjectAvgs: Record<string, number>, subjectCoefs: Record<string, number>): number | null;
/** Competition ranking (1, 2, 2, 4); averages compared at 2 decimals so display ties rank together. */
export declare function rank<T extends {
    id: string;
    avg: number | null;
}>(rows: T[]): (T & {
    rank: number | null;
})[];
export declare function classStats(avgs: number[]): {
    min: number;
    max: number;
    mean: number;
} | null;
export interface ReportLine {
    subjectId: string;
    coefficient: number;
    average: Displayed;
}
export interface ReportCard {
    lines: ReportLine[];
    general: Displayed | null;
    rank: number | null;
    classSize: number;
}
/** Report card content, every value shown in the student's active scale. */
export declare function buildReportCard(p: {
    grades: GradeIn[];
    subjectCoefs: Record<string, number>;
    scale: GradingScale;
    locale?: string;
    colors?: ColorBand[];
    rank?: number | null;
    classSize?: number;
}): ReportCard;
