/** Badge attendance (QR code or RFID card): pure rules, no country-specific value (grace and absence limits come from the school settings). */
export interface ScanRule { graceMin: number; absentAfterMin: number }
export const DEFAULT_SCAN_RULE: ScanRule = { graceMin: 5, absentAfterMin: 30 };
export type ScanStatus = 'present' | 'late' | 'absent';

/** Compare the scan time with the start of the lesson: within the grace period = present, then late, after the limit = absent. */
export function classifyScan(scannedAt: string | Date, startsAt: string | Date, rule: ScanRule = DEFAULT_SCAN_RULE): { status: ScanStatus; minutesLate: number } {
  const diff = Math.round((new Date(scannedAt).getTime() - new Date(startsAt).getTime()) / 60000);
  if (Number.isNaN(diff)) throw new Error('invalid date');
  if (diff <= rule.graceMin) return { status: 'present', minutesLate: 0 };
  if (diff > rule.absentAfterMin) return { status: 'absent', minutesLate: diff };
  return { status: 'late', minutesLate: diff };
}

/** Badge codes are random and opaque: nothing about the student appears in the QR code or on the card. */
export const BADGE_CODE = /^[A-Za-z0-9_-]{8,64}$/;
