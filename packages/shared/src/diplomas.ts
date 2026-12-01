/** Diplomas, certificates and attestations with a verifiable QR code: pure rules. */
export const DIPLOMA_KINDS = ['diploma', 'certificate', 'attestation'] as const;
export type DiplomaKind = (typeof DIPLOMA_KINDS)[number];

/** Serial number printed on the document: PREFIX-YEAR-000123. */
export function diplomaSerial(prefix: string, year: number, n: number): string {
  if (!/^[A-Z]{2,6}$/.test(prefix)) throw new Error('prefix must be 2 to 6 capital letters');
  if (!Number.isInteger(n) || n < 1) throw new Error('n must be a positive integer');
  return `${prefix}-${year}-${String(n).padStart(6, '0')}`;
}

/** The public verification page shows a reduced name (first letter of each part) so that it does not expose a minor's identity to anyone holding a link. */
export function maskName(first: string, last: string): string {
  const cut = (s: string) => { const t = s.trim(); return t ? `${t[0]!.toUpperCase()}${'.'}` : ''; };
  return `${cut(first)} ${last.trim().toUpperCase()}`.trim();
}

/** Address encoded in the QR code. The token is random: nothing about the student is in the URL. */
export function verifyUrl(base: string, slug: string, token: string): string {
  if (!/^[a-z0-9_]{2,40}$/.test(slug)) throw new Error('invalid school');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new Error('invalid token');
  return `${base.replace(/\/+$/, '')}/verify/${slug}/${token}`;
}
