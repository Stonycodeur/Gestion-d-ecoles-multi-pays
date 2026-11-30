export type SchoolType = 'primary' | 'college' | 'lycee' | 'university';
export type AxisWeights = Record<string, number>;
export type Axes = Record<string, number>;
/** Default axes and weights per level. Extra-axis weights are not fixed by the spec (decision D-017): tenant config overrides them. */
export declare const OAA_LEVEL_PROFILES: Record<SchoolType, AxisWeights>;
/** Generic form of the spec formula: sum(axis x weight) / sum(weights), rounded to an integer. */
export declare function computeOaaAxes(axes: Axes, weights: AxisWeights): number;
export interface Part {
    value: number | null | undefined;
    weight: number;
}
/** Weighted mean of the parts that exist; `fallback` when none does (new students start at the configured initial value). */
export declare function blend(parts: Part[], fallback: number): number;
export interface AxisSources {
    gradeAvgBySubjectCategory: Record<string, number | null>;
    quizAvg: number | null;
    individualGameAvg: number | null;
    groupChallengeAvg: number | null;
    attendanceAxis: number | null;
    assessments: Record<string, number | null>;
}
export interface FeedWeights {
    quizInAcademic: number;
    gamesInAdaptability: number;
    assessmentInAxis: number;
    groupInSocial: number;
    attendanceInSocial: number;
}
export declare const DEFAULT_FEED_WEIGHTS: FeedWeights;
/** Computes every axis of the level profile from its sources. Axes without data keep the initial value. */
export declare function deriveAxes(profile: AxisWeights, src: AxisSources, initial: number, fw?: FeedWeights): Axes;
export interface PenaltyRule {
    code: string;
    label_fr: string;
    label_en: string;
}
export declare const DEFAULT_PENALTIES: PenaltyRule[];
/** A penalty is proposed (never applied automatically) when the score is under the penalty threshold (% of max). */
export declare function penaltyDue(score100: number, penaltyThreshold: number, active: boolean): boolean;
