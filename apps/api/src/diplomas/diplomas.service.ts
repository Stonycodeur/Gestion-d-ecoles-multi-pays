import { BrandingService } from '../branding/branding.service';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { can, DIPLOMA_KINDS, diplomaSerial, maskName, verifyUrl, type Principal } from '@ecolemanager/shared';
import { TenantDb, type Q } from '../pedagogy/tenant-db.service';
import { PedagogyService } from '../pedagogy/pedagogy.service';
import { AuditService } from '../core/audit.service';
import { mapDbError, uuid } from '../pedagogy/validate';
import { sharedPool } from '../core/shared-pool';
import { diplomaPdf } from './diploma-pdf';

const text = (v: unknown, name: string, min: number, max: number): string => { if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max) throw new BadRequestException(`${name}: ${min} to ${max} characters`); return v.trim(); };
const optText = (v: unknown, name: string, max: number): string | null => (v === undefined || v === null || v === '' ? null : text(v, name, 1, max));

/** Diplomas, certificates and attestations. Each one carries a serial number and a QR code that opens a public page confirming (or denying) its authenticity. */
@Injectable()
export class DiplomasService {
  private ready = new Set<string>();
  constructor(private readonly db: TenantDb, private readonly ped: PedagogyService, private readonly audit: AuditService, private readonly branding: BrandingService) {}

  private async ensure(slug: string) {
    if (this.ready.has(slug)) return;
    await sharedPool()!.query('SELECT provision_diplomas($1)', [slug]);
    this.ready.add(slug);
  }
  private tx<T>(slug: string, fn: (q: Q) => Promise<T>): Promise<T> { return this.ensure(slug).then(() => this.db.run(slug, (q) => fn(q))).catch((e) => mapDbError(e)); }
  private manager = (p: Principal, slug: string) => can(p, 'diplomas:manage', { tenantId: slug }).allowed;
  private base = () => process.env.PUBLIC_WEB_URL ?? 'http://localhost:3001';

  async issue(slug: string, p: Principal, b: any) {
    this.ped.authorize(p, slug, 'diplomas:manage');
    const studentId = uuid(b?.student_id, 'student_id');
    if (!(DIPLOMA_KINDS as readonly string[]).includes(b.kind)) throw new BadRequestException(`kind: one of ${DIPLOMA_KINDS.join(', ')}`);
    const title = text(b.title, 'title', 3, 200); const mention = optText(b.mention, 'mention', 60); const year = optText(b.school_year, 'school_year', 20);
    const issuedOn = b.issued_on === undefined ? new Date().toISOString().slice(0, 10) : b.issued_on;
    if (typeof issuedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(issuedOn)) throw new BadRequestException('issued_on must be YYYY-MM-DD');
    const row = await this.tx(slug, async (q) => {
      if (!(await q('SELECT 1 FROM students WHERE id = $1', [studentId]))[0]) throw new NotFoundException('student not found');
      const n = Number((await q("SELECT nextval('diploma_seq') AS n"))[0].n);
      const prefix = b.kind === 'diploma' ? 'DIP' : b.kind === 'certificate' ? 'CER' : 'ATT';
      return (await q('INSERT INTO diplomas(student_id, kind, title, mention, school_year, issued_on, serial, verify_token, issued_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
        [studentId, b.kind, title, mention, year, issuedOn, diplomaSerial(prefix, Number(issuedOn.slice(0, 4)), n), randomBytes(18).toString('base64url'), p.id]))[0];
    });
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'diploma.issue', entity: 'diploma', entityId: row.id, details: { student_id: studentId, kind: b.kind, serial: row.serial } });
    return row;
  }

  /** Staff see every document; a student only his own, a guardian only those of the linked children. */
  async list(slug: string, p: Principal, studentId?: string) {
    const staff = this.manager(p, slug);
    if (!staff) this.ped.authorize(p, slug, 'diplomas:read');
    const own = p.studentId ? [p.studentId] : (p.childIds ?? []);
    if (!staff && !own.length) return [];
    const sid = studentId ? uuid(studentId, 'student_id') : null;
    if (!staff && sid && !own.includes(sid)) throw new ForbiddenException('not your document');
    const ids = staff ? null : own;
    const rows: any[] = await this.tx(slug, (q) => q(`SELECT d.id, d.student_id, d.kind, d.title, d.mention, d.school_year, d.issued_on, d.serial, d.status, d.revoked_reason, d.verify_token, s.first_name, s.last_name
      FROM diplomas d JOIN students s ON s.id = d.student_id WHERE ($1::uuid IS NULL OR d.student_id = $1) AND ($2::uuid[] IS NULL OR d.student_id = ANY($2)) ORDER BY d.created_at DESC LIMIT 500`, [sid, ids]));
    return rows.map(({ verify_token, ...r }) => ({ ...r, verify_url: verifyUrl(this.base(), slug, verify_token) }));
  }

  async revoke(slug: string, p: Principal, id: string, reason: unknown) {
    this.ped.authorize(p, slug, 'diplomas:manage');
    const why = text(reason, 'reason', 3, 300);
    const r = await this.tx(slug, async (q) => (await q("UPDATE diplomas SET status = 'revoked', revoked_at = NOW(), revoked_reason = $2 WHERE id = $1 AND status = 'active' RETURNING id, serial", [uuid(id, 'id'), why]))[0]);
    if (!r) throw new NotFoundException('active document not found');
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'diploma.revoke', entity: 'diploma', entityId: r.id, details: { serial: r.serial, reason: why } });
    return { revoked: true };
  }

  async pdf(slug: string, p: Principal, id: string, locale = 'fr') {
    const staff = this.manager(p, slug);
    if (!staff) this.ped.authorize(p, slug, 'diplomas:read');
    const d = await this.tx(slug, async (q) => (await q(`SELECT d.*, s.first_name, s.last_name, t.name AS school FROM diplomas d JOIN students s ON s.id = d.student_id JOIN public.tenants t ON t.slug = $2 WHERE d.id = $1`, [uuid(id, 'id'), slug]))[0]);
    if (!d) throw new NotFoundException('document not found');
    if (!staff) { const own = p.studentId ? [p.studentId] : (p.childIds ?? []); if (!own.includes(d.student_id)) throw new ForbiddenException('not your document'); }
    const brand = (await this.branding.own(slug)).branding;   // white label: school name, colour and logo on the letterhead
    const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(brand.logo_data ?? '');
    return diplomaPdf({ logo: m && m[1] !== 'webp' ? Buffer.from(m[2], 'base64') : null, color: brand.primary_color, school: brand.display_name || d.school, student: `${d.first_name} ${d.last_name}`, kind: d.kind, title: d.title, mention: d.mention, schoolYear: d.school_year, issuedOn: String(d.issued_on).slice(0, 10),
      serial: d.serial, url: verifyUrl(this.base(), slug, d.verify_token), revoked: d.status === 'revoked', locale });
  }

  /** Public, no sign-in: confirms the document and shows a reduced name; an unknown or malformed token gets the same answer. */
  async verify(slug: string, token: string) {
    if (!/^[a-z0-9_]{2,40}$/.test(slug ?? '') || !/^[A-Za-z0-9_-]{16,64}$/.test(token ?? '')) throw new NotFoundException('document not found');
    let row: any;
    try { row = await this.tx(slug, async (q) => (await q('SELECT d.kind, d.title, d.mention, d.issued_on, d.serial, d.status, d.revoked_at, s.first_name, s.last_name FROM diplomas d JOIN students s ON s.id = d.student_id WHERE d.verify_token = $1', [token]))[0]); }
    catch { throw new NotFoundException('document not found'); }
    if (!row) throw new NotFoundException('document not found');
    const school = (await sharedPool()!.query('SELECT name FROM public.tenants WHERE slug = $1', [slug])).rows[0]?.name ?? slug;
    return { valid: row.status === 'active', status: row.status, kind: row.kind, title: row.title, mention: row.mention, issued_on: String(row.issued_on).slice(0, 10), serial: row.serial, school, holder: maskName(row.first_name, row.last_name), revoked_at: row.revoked_at };
  }
}
