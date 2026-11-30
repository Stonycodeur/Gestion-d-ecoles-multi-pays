"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isoWeekday = isoWeekday;
exports.substitutionProblems = substitutionProblems;
exports.teacherWorkload = teacherWorkload;
function isoWeekday(date) { return ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1; }
/** Why a teacher cannot cover `slot` on `onDate` (empty list = ok). Spec 6.5: replacement of a teacher. */
function substitutionProblems(published, slot, onDate, substituteId, existing) {
    const out = [];
    if (isoWeekday(onDate) !== slot.day)
        out.push('date does not fall on the weekday of the slot');
    if (substituteId === slot.teacherId)
        out.push('substitute is the regular teacher');
    if (published.some((s) => s.teacherId === substituteId && s.day === slot.day && s.period === slot.period))
        out.push('substitute teaches another class at that time');
    if (existing.some((e) => e.onDate === onDate && e.day === slot.day && e.period === slot.period && e.substituteId === substituteId))
        out.push('substitute already covers another class at that time');
    return out;
}
function teacherWorkload(assigned, max, contractHours = null) {
    return { assigned, max, remaining: Math.max(0, max - assigned), overload: assigned > max, contractHours, belowContract: contractHours !== null && assigned < contractHours };
}
