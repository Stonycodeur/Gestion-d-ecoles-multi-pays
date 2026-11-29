"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectConflicts = detectConflicts;
exports.conflictsWith = conflictsWith;
exports.generateTimetable = generateTimetable;
exports.exportICal = exportICal;
/** Business rules 6.5: one teacher, one room and one class cannot be in two places at once. */
function detectConflicts(slots) {
    const seen = new Map();
    const add = (kind, id, s, i) => {
        if (!id)
            return;
        const k = `${kind}|${id}|${s.day}|${s.period}`;
        const a = seen.get(k);
        if (a)
            a.push(i);
        else
            seen.set(k, [i]);
    };
    slots.forEach((s, i) => { add('teacher', s.teacherId, s, i); add('room', s.roomId, s, i); add('class', s.classId, s, i); });
    const out = [];
    for (const [k, idx] of seen) {
        if (idx.length < 2)
            continue;
        const [kind, id, day, period] = k.split('|');
        out.push({ kind: kind, id, day: Number(day), period: Number(period), slotIndexes: idx });
    }
    return out;
}
/** Would adding `s` to `slots` create a conflict? (used by drag and drop and substitutions) */
function conflictsWith(slots, s) {
    return detectConflicts([...slots, s]).filter((c) => c.slotIndexes.includes(slots.length));
}
/** Constraint-based generation: ordered backtracking (hardest teachers first), spreading a subject over the week. */
function generateTimetable(inp) {
    const maxPerDay = inp.maxPerDaySubject ?? 2;
    const load = new Map();
    for (const r of inp.requirements)
        load.set(r.teacherId, (load.get(r.teacherId) ?? 0) + r.hours);
    const reqs = [...inp.requirements].sort((a, b) => (load.get(b.teacherId) - load.get(a.teacherId)) || a.classId.localeCompare(b.classId) || a.subjectId.localeCompare(b.subjectId));
    const sessions = [];
    for (const r of reqs)
        for (let n = 0; n < r.hours; n++)
            sessions.push({ r, n });
    const busy = { teacher: new Set(), klass: new Set(), room: new Set() };
    const perDay = new Map();
    const unavailable = new Set();
    for (const [t, list] of Object.entries(inp.teacherUnavailable ?? {}))
        for (const u of list)
            unavailable.add(`${t}|${u.day}|${u.period}`);
    const placed = [];
    let best = [];
    let nodes = 0;
    const limit = inp.nodeLimit ?? 200000;
    const candidates = (idx) => {
        const { r, n } = sessions[idx];
        const out = [];
        inp.days.forEach((day, di) => {
            const sub = perDay.get(`${r.classId}|${r.subjectId}|${day}`) ?? 0;
            if (sub >= maxPerDay)
                return;
            for (let period = 0; period < inp.periodsPerDay; period++) {
                if (busy.teacher.has(`${r.teacherId}|${day}|${period}`) || busy.klass.has(`${r.classId}|${day}|${period}`))
                    continue;
                if (unavailable.has(`${r.teacherId}|${day}|${period}`))
                    continue;
                // prefer days where the subject is absent, rotating the preferred day per session
                const rot = (di - n + inp.days.length * 10) % inp.days.length;
                out.push({ day, period, score: sub * 1000 + rot * 10 + period });
            }
        });
        return out.sort((a, b) => a.score - b.score);
    };
    const dfs = (idx) => {
        if (idx > best.length && placed.length > best.length)
            best = placed.slice();
        if (idx === sessions.length)
            return true;
        if (++nodes > limit)
            return false;
        const { r } = sessions[idx];
        for (const c of candidates(idx)) {
            let room = null;
            if (inp.rooms.length) {
                room = inp.rooms.find((x) => !busy.room.has(`${x}|${c.day}|${c.period}`)) ?? null;
                if (!room)
                    continue;
            }
            const kT = `${r.teacherId}|${c.day}|${c.period}`, kC = `${r.classId}|${c.day}|${c.period}`, kR = room ? `${room}|${c.day}|${c.period}` : '';
            const kD = `${r.classId}|${r.subjectId}|${c.day}`;
            busy.teacher.add(kT);
            busy.klass.add(kC);
            if (kR)
                busy.room.add(kR);
            perDay.set(kD, (perDay.get(kD) ?? 0) + 1);
            placed.push({ classId: r.classId, subjectId: r.subjectId, teacherId: r.teacherId, roomId: room, day: c.day, period: c.period });
            if (dfs(idx + 1))
                return true;
            placed.pop();
            busy.teacher.delete(kT);
            busy.klass.delete(kC);
            if (kR)
                busy.room.delete(kR);
            perDay.set(kD, perDay.get(kD) - 1);
            if (nodes > limit)
                return false;
        }
        return false;
    };
    const ok = dfs(0);
    const slots = ok ? placed.slice() : best;
    const remaining = new Map();
    for (const r of inp.requirements)
        remaining.set(`${r.classId}|${r.subjectId}`, r.hours);
    for (const s of slots)
        remaining.set(`${s.classId}|${s.subjectId}`, remaining.get(`${s.classId}|${s.subjectId}`) - 1);
    const unplaced = [...remaining].filter(([, v]) => v > 0).map(([k, v]) => ({ classId: k.split('|')[0], subjectId: k.split('|')[1], remaining: v }));
    return { slots, unplaced, complete: unplaced.length === 0 };
}
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const esc = (t) => t.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const fold = (l) => (l.length <= 75 ? l : l.match(/.{1,74}/g).join('\r\n '));
/** iCalendar export (spec 6.5): weekly recurring events until the end of the term. */
function exportICal(i) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EcoleManager Pro//EDT//FR', 'CALSCALE:GREGORIAN'];
    const base = new Date(`${i.firstMonday}T00:00:00Z`);
    i.slots.forEach((s, idx) => {
        const t = i.periodTimes[s.period];
        if (!t)
            return;
        const d = new Date(base.getTime() + (s.day - 1) * 86400000);
        const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
        const hm = (x) => x.replace(':', '') + '00';
        lines.push('BEGIN:VEVENT', `UID:slot-${idx}-${s.classId}-${s.day}-${s.period}@ecolemanager`, `DTSTAMP:${ymd}T000000Z`, `DTSTART;TZID=${i.timezone}:${ymd}T${hm(t.start)}`, `DTEND;TZID=${i.timezone}:${ymd}T${hm(t.end)}`, `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[s.day - 1]};UNTIL=${i.until.replace(/-/g, '')}T235959Z`, `SUMMARY:${esc(i.label(s))}`, 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
}
