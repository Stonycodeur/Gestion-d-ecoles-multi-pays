/** Phase 6b (spec 6.18): ministry connectors are DATA in the country reference; this file only knows how to minimise, serialise and track a transmission. */
export type MinistryFormat = 'csv' | 'json' | 'xml';
export interface ConnectorConfig {
    code: string;
    label_fr?: string;
    label_en?: string;
    mode: 'api' | 'file';
    formats: MinistryFormat[];
    datasets: string[];
    sandbox?: boolean;
    endpoint?: string;
    fields?: Record<string, string[]>;
}
export declare function datasetFields(c: ConnectorConfig, dataset: string): string[];
export declare function validateConnector(c: ConnectorConfig): string[];
/** Keeps only whitelisted fields; anything else (names of guardians, addresses, payment data…) never leaves the school. */
export declare function minimise(rows: Record<string, unknown>[], fields: string[]): Record<string, unknown>[];
/** Deterministic serialisation (no timestamp inside) so that the checksum identifies the content. */
export declare function serialize(format: MinistryFormat, dataset: string, rows: Record<string, unknown>[], fields: string[]): string;
export declare const checksum: (payload: string) => string;
export type TransmissionStatus = 'prepared' | 'validated' | 'rejected' | 'sent' | 'failed' | 'cancelled';
export declare const canMove: (from: TransmissionStatus, to: TransmissionStatus) => boolean;
export declare const MAX_ATTEMPTS = 5;
/** Exponential back-off: 1, 2, 4, 8 … minutes, capped at 6 h. */
export declare const retryDelaySec: (attempt: number) => number;
export declare function isDue(t: {
    status: TransmissionStatus;
    attempts: number;
    next_retry_at: string | null;
    scheduled_for: string | null;
}, now?: number): boolean;
