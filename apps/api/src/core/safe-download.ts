import { StreamableFile } from '@nestjs/common';

/** Types a user-uploaded file may be served as. Anything else (text/html, image/svg+xml, application/xhtml+xml, scripts...) is served as an opaque download. */
const SAFE = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'text/plain', 'text/csv', 'application/zip', 'application/json',
  'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'video/mp4', 'video/webm',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet', 'application/vnd.oasis.opendocument.presentation',
]);

export function safeContentType(t: string | undefined | null): string {
  const base = String(t ?? '').split(';')[0].trim().toLowerCase();
  return SAFE.has(base) ? base : 'application/octet-stream';
}

/** Content-Disposition value: always an attachment, the file name stripped of control characters and quotes, with an RFC 5987 UTF-8 form. */
export function attachmentDisposition(name: string): string {
  const clean = String(name ?? 'file').replace(/[\u0000-\u001f\u007f"\\/;]/g, '_').slice(0, 150) || 'file';
  const ascii = clean.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

export const safeFile = (f: { data: Buffer; contentType: string; filename: string }) => new StreamableFile(f.data, { type: safeContentType(f.contentType), disposition: attachmentDisposition(f.filename) });
