"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_ABSENCE_CONFIG = void 0;
exports.attendanceStats = attendanceStats;
exports.absenceAlert = absenceAlert;
exports.socialAxisFromAttendance = socialAxisFromAttendance;
function attendanceStats(recs) {
    const s = { absences: 0, unjustified: 0, justified: 0, pending: 0, lates: 0 };
    for (const r of recs) {
        if (r.kind === 'late') {
            s.lates++;
            continue;
        }
        s.absences++;
        if (r.status === 'justified')
            s.justified++;
        else if (r.status === 'pending')
            s.pending++;
        else
            s.unjustified++; // unjustified and rejected both count against the student
    }
    return s;
}
exports.DEFAULT_ABSENCE_CONFIG = { warnUnjustified: 3, criticalUnjustified: 5, perUnjustified: 5, perLate: 1, maxSocialPenalty: 30 };
function absenceAlert(s, c = exports.DEFAULT_ABSENCE_CONFIG) {
    if (s.unjustified >= c.criticalUnjustified)
        return 'critical';
    if (s.unjustified >= c.warnUnjustified)
        return 'warning';
    return 'ok';
}
/** Social-contribution axis of the OAA (spec 6.8): 100 minus a capped penalty. Justified absences do not count. */
function socialAxisFromAttendance(s, c = exports.DEFAULT_ABSENCE_CONFIG) {
    const penalty = Math.min(c.maxSocialPenalty, s.unjustified * c.perUnjustified + s.lates * c.perLate);
    return Math.max(0, 100 - penalty);
}
