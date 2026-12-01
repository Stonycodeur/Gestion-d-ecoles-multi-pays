/** White label: every school (or group of schools) can show its own name, logo and colour, and set its own rules. Pure functions, no country- or school-specific value. */
export interface Branding { display_name?: string; tagline?: string; primary_color?: string; logo_data?: string; support_email?: string; website?: string; footer_text?: string; hide_platform_name?: boolean }
export const PLATFORM_BRANDING: Required<Pick<Branding, 'display_name' | 'primary_color'>> & Branding = { display_name: 'ÉcoleManager Pro', primary_color: '#1d4ed8', hide_platform_name: false };

const HEX = /^#[0-9a-fA-F]{6}$/;
const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function luminance(hex: string): number {
  if (!HEX.test(hex)) throw new Error('invalid colour');
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

export const LOGO_MAX_CHARS = 150_000;
const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Validates and cleans a branding submission. Text on the primary colour is white, so the colour must give a contrast of at least 4.5 (WCAG 2.1 AA). SVG logos are refused (scripts). */
export function validateBranding(input: unknown): { ok: true; value: Branding } | { ok: false; errors: string[] } {
  const errors: string[] = []; const v: Branding = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['branding must be an object'] };
  const o = input as Record<string, unknown>;
  const text = (k: keyof Branding, max: number) => { const x = o[k]; if (x === undefined || x === null || x === '') return; if (typeof x !== 'string' || x.trim().length > max) { errors.push(`${k}: at most ${max} characters`); return; } (v as any)[k] = x.trim(); };
  text('display_name', 80); text('tagline', 160); text('footer_text', 200);
  if (o.primary_color !== undefined && o.primary_color !== null && o.primary_color !== '') {
    if (typeof o.primary_color !== 'string' || !HEX.test(o.primary_color)) errors.push('primary_color: use #RRGGBB');
    else if (contrastRatio(o.primary_color, '#ffffff') < 4.5) errors.push('primary_color: too light, white text on it would be hard to read (contrast of at least 4.5 required)');
    else v.primary_color = o.primary_color.toLowerCase();
  }
  if (o.logo_data !== undefined && o.logo_data !== null && o.logo_data !== '') {
    if (typeof o.logo_data !== 'string' || !LOGO.test(o.logo_data)) errors.push('logo_data: a PNG, JPEG or WebP image as a data URL');
    else if (o.logo_data.length > LOGO_MAX_CHARS) errors.push(`logo_data: image too large (about ${Math.floor(LOGO_MAX_CHARS * 0.75 / 1000)} KB at most)`);
    else v.logo_data = o.logo_data;
  }
  if (o.support_email !== undefined && o.support_email !== null && o.support_email !== '') { if (typeof o.support_email !== 'string' || !EMAIL.test(o.support_email) || o.support_email.length > 120) errors.push('support_email is invalid'); else v.support_email = o.support_email.trim(); }
  if (o.website !== undefined && o.website !== null && o.website !== '') { if (typeof o.website !== 'string' || !/^https:\/\/[^\s]+$/.test(o.website) || o.website.length > 200) errors.push('website: an https:// address'); else v.website = o.website; }
  if (o.hide_platform_name !== undefined) { if (typeof o.hide_platform_name !== 'boolean') errors.push('hide_platform_name must be true or false'); else v.hide_platform_name = o.hide_platform_name; }
  return errors.length ? { ok: false, errors } : { ok: true, value: v };
}

/** Effective branding: platform defaults, then the group, then the school (the school wins field by field). */
export function resolveBranding(schoolName: string, group?: Branding | null, school?: Branding | null): Branding & { display_name: string; primary_color: string } {
  const merged: Branding = { ...PLATFORM_BRANDING, ...(group ?? {}), ...(school ?? {}) };
  return { ...merged, display_name: (school?.display_name ?? group?.display_name ?? schoolName) || PLATFORM_BRANDING.display_name, primary_color: merged.primary_color ?? PLATFORM_BRANDING.primary_color };
}

/** Rules a school or group can switch on or off. The group may lock keys: the schools of the group cannot change them. */
export const RULE_KEYS = ['online_enrolment', 'public_directory', 'student_ranking', 'parent_messaging'] as const;
export type RuleKey = (typeof RULE_KEYS)[number];
export interface Rules { flags?: Partial<Record<RuleKey, boolean>>; locked?: RuleKey[] }
export const DEFAULT_RULES: Record<RuleKey, boolean> = { online_enrolment: true, public_directory: true, student_ranking: true, parent_messaging: true };

export function validateRules(input: unknown): { ok: true; value: Rules } | { ok: false; errors: string[] } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['rules must be an object'] };
  const o = input as Record<string, unknown>; const errors: string[] = []; const flags: Partial<Record<RuleKey, boolean>> = {}; let locked: RuleKey[] | undefined;
  if (o.flags !== undefined) {
    if (!o.flags || typeof o.flags !== 'object' || Array.isArray(o.flags)) errors.push('flags must be an object');
    else for (const [k, x] of Object.entries(o.flags as object)) { if (!(RULE_KEYS as readonly string[]).includes(k)) errors.push(`unknown rule ${k}`); else if (typeof x !== 'boolean') errors.push(`${k} must be true or false`); else flags[k as RuleKey] = x; }
  }
  if (o.locked !== undefined) {
    if (!Array.isArray(o.locked) || o.locked.some((k) => !(RULE_KEYS as readonly string[]).includes(String(k)))) errors.push('locked must list known rules');
    else locked = [...new Set(o.locked as RuleKey[])];
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: { flags, ...(locked ? { locked } : {}) } };
}
/** Keys a school tries to change although its group locked them. */
export function lockedViolations(group: Rules | null | undefined, school: Rules): RuleKey[] {
  const lockedKeys = new Set(group?.locked ?? []);
  return Object.keys(school.flags ?? {}).filter((k) => lockedKeys.has(k as RuleKey)) as RuleKey[];
}
/** Effective rules: defaults, then the group, then the school (except locked keys, which keep the group value). */
export function resolveRules(group?: Rules | null, school?: Rules | null): Record<RuleKey, boolean> {
  const out = { ...DEFAULT_RULES, ...(group?.flags ?? {}) } as Record<RuleKey, boolean>;
  const lockedKeys = new Set(group?.locked ?? []);
  for (const [k, v] of Object.entries(school?.flags ?? {})) if (!lockedKeys.has(k as RuleKey) && typeof v === 'boolean') out[k as RuleKey] = v;
  return out;
}

/** A custom domain is a lower-case host name (no scheme, path or port). Null when invalid. */
export function normalizeHost(raw: string): string | null {
  const h = raw.trim().toLowerCase();
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(h) ? h : null;
}
