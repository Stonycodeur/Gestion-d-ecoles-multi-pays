/** School-year defaults, derived from the country's academic calendar (data, not code): the year starts in the first period's start month and
 *  ends in the last period's end month. A calendar that starts in a later month than it ends spans two calendar years (e.g. October → June). */
export interface CalendarPeriod { code: string; start_month: number; end_month: number }
export interface SchoolYear { label: string; starts_on: string; ends_on: string }

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function yearFromStart(periods: CalendarPeriod[], startYear: number): SchoolYear {
  if (!periods.length) throw new Error('the calendar has no period');
  const first = periods[0].start_month; const last = periods[periods.length - 1].end_month;
  const spans = first > last;
  const endYear = spans ? startYear + 1 : startYear;
  return { label: spans ? `${startYear}-${endYear}` : String(startYear), starts_on: `${startYear}-${pad(first)}-01`, ends_on: `${endYear}-${pad(last)}-${pad(lastDay(endYear, last))}` };
}

/** The school year that contains `today` (or the one about to start when `today` falls in the long break before the first period). */
export function defaultYear(periods: CalendarPeriod[], today: Date = new Date()): SchoolYear {
  const first = periods[0]?.start_month ?? 9; const last = periods[periods.length - 1]?.end_month ?? 6;
  const m = today.getUTCMonth() + 1; const y = today.getUTCFullYear();
  const spans = first > last;
  // Two-year calendar: the year began in `first` of this or last calendar year. One-year calendar: it is the current calendar year.
  const startYear = spans ? (m >= first ? y : y - 1) : y;
  // Right after the end (between `last` and `first`), the next year is the useful default.
  const afterEnd = spans ? (m > last && m < first) : false;
  return yearFromStart(periods, afterEnd ? y : startYear);
}

export const YEAR_LABEL = /^\d{4}(-\d{4})?$/;
/** The following school year label ("2026-2027" → "2027-2028", "2026" → "2027"). */
export function nextYearLabel(label: string): string {
  if (!YEAR_LABEL.test(label)) throw new Error('invalid school year');
  return label.includes('-') ? label.split('-').map((n) => Number(n) + 1).join('-') : String(Number(label) + 1);
}
