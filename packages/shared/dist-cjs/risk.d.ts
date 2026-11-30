export declare const RISK_FEATURES: readonly ['avg100', 'trend', 'unjustified_rate', 'late_rate', 'oaa', 'xp_30d', 'quiz_avg'];
export type RiskFeature = (typeof RISK_FEATURES)[number];
export type RiskFeatures = Record<RiskFeature, number>;
export type RiskLevel = 'low' | 'medium' | 'high';
/** Linear (logistic) model. For a linear model the SHAP value of a feature is exactly coef * (x - mean), so factors are exact. */
export interface LinearRiskModel {
    type: 'logistic';
    version: string;
    features: string[];
    intercept: number;
    coefs: number[];
    means: number[];
    stds: number[];
    thresholds: {
        medium: number;
        high: number;
    };
    card?: Record<string, unknown>;
}
export interface RiskFactor {
    feature: string;
    contribution: number;
    value: number;
}
export interface RiskPrediction {
    probability: number;
    level: RiskLevel;
    factors: RiskFactor[];
    modelVersion: string;
    advisoryOnly: true;
}
export declare function predictRisk(m: LinearRiskModel, x: Partial<RiskFeatures> & Record<string, number>): RiskPrediction;
/** Suggested support actions from the factors that push the risk UP. Suggestions only: a human decides. */
export declare function recommendations(p: RiskPrediction, lang: 'fr' | 'en', max?: number): string[];
export interface BiasRow {
    group: string;
    n: number;
    highRiskRate: number;
}
export interface BiasReport {
    rows: BiasRow[];
    disparateImpactRatio: number | null;
    flagged: boolean;
}
/** Four-fifths rule on the rate of "high risk" flags between groups (attributes are NOT model inputs). */
export declare function biasReport(items: {
    group: string;
    level: RiskLevel;
}[], minGroupSize?: number): BiasReport;
