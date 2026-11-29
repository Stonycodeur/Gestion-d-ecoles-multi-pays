export interface Slot {
    classId: string;
    subjectId: string;
    teacherId: string;
    roomId?: string | null;
    day: number;
    period: number;
}
export interface Conflict {
    kind: 'teacher' | 'room' | 'class';
    id: string;
    day: number;
    period: number;
    slotIndexes: number[];
}
/** Business rules 6.5: one teacher, one room and one class cannot be in two places at once. */
export declare function detectConflicts(slots: Slot[]): Conflict[];
/** Would adding `s` to `slots` create a conflict? (used by drag and drop and substitutions) */
export declare function conflictsWith(slots: Slot[], s: Slot): Conflict[];
export interface Requirement {
    classId: string;
    subjectId: string;
    teacherId: string;
    hours: number;
}
export interface GenInput {
    requirements: Requirement[];
    rooms: string[];
    days: number[];
    periodsPerDay: number;
    teacherUnavailable?: Record<string, {
        day: number;
        period: number;
    }[]>;
    maxPerDaySubject?: number;
    nodeLimit?: number;
}
export interface GenResult {
    slots: Slot[];
    unplaced: {
        classId: string;
        subjectId: string;
        remaining: number;
    }[];
    complete: boolean;
}
/** Constraint-based generation: ordered backtracking (hardest teachers first), spreading a subject over the week. */
export declare function generateTimetable(inp: GenInput): GenResult;
export interface ICalInput {
    slots: Slot[];
    periodTimes: {
        start: string;
        end: string;
    }[];
    firstMonday: string;
    until: string;
    timezone: string;
    label: (s: Slot) => string;
}
/** iCalendar export (spec 6.5): weekly recurring events until the end of the term. */
export declare function exportICal(i: ICalInput): string;
