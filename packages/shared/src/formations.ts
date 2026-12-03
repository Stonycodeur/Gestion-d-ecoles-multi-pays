// Formations (programmes a school offers, e.g. a degree, a vocational course, a year) shown on the public site, and admission information requests.
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9 ().-]{6,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;

export interface FormationClean {
  code: string; title: string; level: string | null; duration_months: number | null; description: string | null;
  tuition_minor: number | null; currency: string | null; seats: number | null; start_date: string | null; is_open: boolean;
}
type Out<T> = { ok: true; data: T } | { ok: false; errors: string[] };

const text = (errors: string[], v: unknown, name: string, max: number, required = false): string | null => {
  if (v === undefined || v === null || v === '') { if (required) errors.push(`${name} is required`); return null; }
  if (typeof v !== 'string' || v.trim().length === 0 || v.length > max) { errors.push(`${name} is invalid`); return null; }
  return v.trim();
};
const int = (errors: string[], v: unknown, name: string, min: number, max: number): number | null => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) { errors.push(`${name} must be an integer between ${min} and ${max}`); return null; }
  return v;
};

/** Validates a formation entered by the school (all amounts in minor units of its own currency). */
export function validateFormation(b: Record<string, unknown>): Out<FormationClean> {
  const errors: string[] = [];
  const code = text(errors, b.code, 'code', 30, true); if (code && !CODE.test(code)) errors.push('code: 2-30 letters, digits, - or _');
  const title = text(errors, b.title, 'title', 160, true), level = text(errors, b.level, 'level', 60), description = text(errors, b.description, 'description', 2000);
  const duration = int(errors, b.duration_months, 'duration_months', 1, 120), tuition = int(errors, b.tuition_minor, 'tuition_minor', 0, 1_000_000_000_000), seats = int(errors, b.seats, 'seats', 0, 100_000);
  const currency = text(errors, b.currency, 'currency', 3); if (currency && !/^[A-Za-z]{3}$/.test(currency)) errors.push('currency must be a 3-letter code');
  if (tuition !== null && !currency) errors.push('currency is required with tuition_minor');
  let start: string | null = null;
  if (b.start_date !== undefined && b.start_date !== null && b.start_date !== '') {
    if (typeof b.start_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.start_date) || Number.isNaN(Date.parse(b.start_date))) errors.push('start_date must be YYYY-MM-DD'); else start = b.start_date;
  }
  if (b.is_open !== undefined && typeof b.is_open !== 'boolean') errors.push('is_open must be true or false');
  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { code: code!.toUpperCase(), title: title!, level, duration_months: duration, description, tuition_minor: tuition, currency: currency ? currency.toUpperCase() : null, seats, start_date: start, is_open: b.is_open !== false } };
}

export interface InfoRequestClean { name: string; email: string | null; phone: string | null; message: string | null; formation_id: string | null }
/** Validates an admission information request from a visitor. A filled honeypot (`website`) is reported as spam; consent is required. */
export function validateInfoRequest(b: Record<string, unknown>): { ok: true; data: InfoRequestClean } | { ok: false; errors: string[]; spam?: boolean } {
  if (typeof b.website === 'string' && b.website.trim() !== '') return { ok: false, errors: ['rejected'], spam: true };
  const errors: string[] = [];
  const name = text(errors, b.name, 'name', 120, true), email = text(errors, b.email, 'email', 254), phone = text(errors, b.phone, 'phone', 20), message = text(errors, b.message, 'message', 1000);
  if (email && !EMAIL.test(email)) errors.push('email is invalid');
  if (phone && !PHONE.test(phone)) errors.push('phone is invalid');
  if (!email && !phone) errors.push('email or phone is required');
  let formation: string | null = null;
  if (b.formation_id !== undefined && b.formation_id !== null && b.formation_id !== '') { if (typeof b.formation_id !== 'string' || !UUID.test(b.formation_id)) errors.push('formation_id is invalid'); else formation = b.formation_id.toLowerCase(); }
  if (b.consent !== true) errors.push('consent is required (personal data)');
  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { name: name!, email, phone, message, formation_id: formation } };
}

/** Seats left, or null when the formation has no limit. */
export const seatsLeft = (seats: number | null, accepted: number): number | null => (seats === null ? null : Math.max(0, seats - accepted));
