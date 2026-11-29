import type { Slot } from './timetable.ts';
export declare function isoWeekday(date: string): number;
export interface ExistingSub {
    onDate: string;
    day: number;
    period: number;
    substituteId: string;
}
/** Why a teacher cannot cover `slot` on `onDate` (empty list = ok). Spec 6.5: replacement of a teacher. */
export declare function substitutionProblems(published: Slot[], slot: Slot, onDate: string, substituteId: string, existing: ExistingSub[]): string[];
export interface Workload {
    assigned: number;
    max: number;
    remaining: number;
    overload: boolean;
    contractHours: number | null;
    belowContract: boolean;
}
export declare function teacherWorkload(assigned: number, max: number, contractHours?: number | null): Workload;
