/** School-year defaults, derived from the country's academic calendar (data, not code): the year starts in the first period's start month and
 *  ends in the last period's end month. A calendar that starts in a later month than it ends spans two calendar years (e.g. October → June). */
export interface CalendarPeriod {
    code: string;
    start_month: number;
    end_month: number;
}
export interface SchoolYear {
    label: string;
    starts_on: string;
    ends_on: string;
}
export declare function yearFromStart(periods: CalendarPeriod[], startYear: number): SchoolYear;
/** The school year that contains `today` (or the one about to start when `today` falls in the long break before the first period). */
export declare function defaultYear(periods: CalendarPeriod[], today?: Date): SchoolYear;
export declare const YEAR_LABEL: RegExp;
/** The following school year label ("2026-2027" → "2027-2028", "2026" → "2027"). */
export declare function nextYearLabel(label: string): string;
