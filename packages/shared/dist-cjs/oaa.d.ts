export interface OaaWeights {
    academic: number;
    physical: number;
    adaptability: number;
    social_contribution: number;
}
export interface OaaAxes {
    academic: number;
    physical: number;
    adaptability: number;
    social_contribution: number;
}
export declare const DEFAULT_OAA_WEIGHTS: OaaWeights;
export declare const DEFAULT_OAA_THRESHOLDS: {
    readonly warning: 50;
    readonly penalty: 40;
};
/** (A*wA + P*wP + Ad*wAd + S*wS) / sum(weights), on the 0-100 base, rounded to an integer. */
export declare function computeOaa(axes: OaaAxes, weights?: OaaWeights): number;
export type OaaAlert = 'ok' | 'warning' | 'penalty';
export declare function oaaAlert(score100: number, t?: {
    warning: number;
    penalty: number;
}): OaaAlert;
