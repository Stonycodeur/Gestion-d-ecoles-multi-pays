/** One text of the public site in the visitor's language (`key_en` / `key_ar`), falling back to the French base text. */
export function pickText(o: Record<string, any> | null | undefined, key: string, lang: string): string {
  if (!o) return '';
  const v = lang === 'fr' ? undefined : o[`${key}_${lang}`];
  return typeof v === 'string' && v.trim() ? v : (typeof o[key] === 'string' ? o[key] : '');
}
