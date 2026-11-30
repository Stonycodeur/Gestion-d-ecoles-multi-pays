export interface AbsenceRec {
    kind: 'absence' | 'late';
    status: 'unjustified' | 'pending' | 'justified' | 'rejected';
}
export interface AttendanceStats {
    absences: number;
    unjustified: number;
    justified: number;
    pending: number;
    lates: number;
}
export declare function attendanceStats(recs: AbsenceRec[]): AttendanceStats;
export interface AbsenceConfig {
    warnUnjustified: number;
    criticalUnjustified: number;
    perUnjustified: number;
    perLate: number;
    maxSocialPenalty: number;
}
export declare const DEFAULT_ABSENCE_CONFIG: AbsenceConfig;
export declare function absenceAlert(s: AttendanceStats, c?: AbsenceConfig): 'ok' | 'warning' | 'critical';
/** Social-contribution axis of the OAA (spec 6.8): 100 minus a capped penalty. Justified absences do not count. */
export declare function socialAxisFromAttendance(s: AttendanceStats, c?: AbsenceConfig): number;
