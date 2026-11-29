export type ScaleType = 'numeric' | 'letter' | 'mixed' | 'competency';
export type Rounding = 'integer' | 'tenth' | 'quarter' | 'half' | 'none';
export interface Band {
    label: string;
    /** Range on the normalized 0-100 base, inclusive. */
    min: number;
    max: number;
    color?: string;
    mention?: string;
}
export interface GradingScale {
    code: string;
    type: ScaleType;
    min: number;
    max: number;
    step: number;
    decimals: number;
    passMark: number;
    rounding: Rounding;
    bands: Band[];
}
export interface ColorBand {
    minPct: number;
    color: string;
    name: string;
}
/** Default colors, identical for every scale, overridable per school (spec 3 bis). */
export declare const DEFAULT_COLOR_BANDS: ColorBand[];
export declare function roundBy(value: number, rule: Rounding, decimals?: number): number;
export declare function findBand(score100: number, scale: GradingScale): Band | undefined;
/** Value entered in a scale (number, or band label) -> normalized 0-100. */
export declare function toNormalized(input: number | string, scale: GradingScale): number;
export interface Displayed {
    /** Numeric value in the scale (undefined for pure letter scales). */
    value?: number;
    label?: string;
    text: string;
    color: string;
    mention?: string;
    passed: boolean;
}
export declare function colorForPct(pct: number, colors?: ColorBand[]): string;
/** Normalized 0-100 -> display in the active scale. */
export declare function display(score100: number, scale: GradingScale, locale?: string, colors?: ColorBand[]): Displayed;
/** Thresholds are stored as a % of the scale maximum, shown in the local scale. */
export declare function thresholdInScale(pct: number, scale: GradingScale): number;
export interface WeightedGrade {
    score100: number;
    coefficient: number;
}
/** Weighted average computed on the normalized base, so mixed scales stay comparable. */
export declare function weightedAverage100(grades: WeightedGrade[]): number | null;
/** A stored grade keeps its original scale; only the normalized value is compared. */
export interface StoredGrade {
    rawValue: number | string;
    scaleCode: string;
    normalized: number;
}
export declare function storeGrade(input: number | string, scale: GradingScale): StoredGrade;
