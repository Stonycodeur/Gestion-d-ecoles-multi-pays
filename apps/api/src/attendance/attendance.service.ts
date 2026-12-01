import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import QRCode from 'qrcode';
import { BADGE_CODE, classifyScan, DEFAULT_SCAN_RULE, type Principal } from '@ecolemanager/shared';
import { TenantDb, type Q } from '../pedagogy/tenant-db.service';
import { PedagogyService } from '../pedagogy/pedagogy.service';
import { AuditService } from '../core/audit.service';
import { mapDbError, num, uuid } from '../pedagogy/validate';
import { poolConfig } from '../core/db-config';

const day = (iso: string) => iso.slice(0, 10);
const isoOrNow = (v: unknown): string => { if (v === undefined || v === null || v === '') return new Date().toISOString(); if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw new BadRequestException('at must be a date and time'); return new Date(v).toISOString(); };

/** Attendance by badge: a student badge (QR code or RFID card) is scanned at the gate or in class; late arrivals and closing the roll create absences. */
@Injectable()
export class AttendanceService {
  private ready = new Set<string>(); private pool?: Pool;
  constructor(private readonly db: TenantDb, private readonly ped: PedagogyService, private readonly audit: AuditService) {}

  private async ensure(slug: string) {
    if (this.ready.has(slug)) return;
    this.pool ??= new Pool(poolConfig());
    await this.pool.query('SELECT provision_attendance_scan($1)', [slug]);
    this.ready.add(slug);
  }
  private tx<T>(slug: string, fn: (q: Q) => Promise<T>): Promise<T> { return this.ensure(slug).then(() => this.db.run(slug, (q) => fn(q))).catch((e) => mapDbError(e)); }
  private async log(slug: string, p: Principal, action: string, entity: string, id?: string, details?: Record<string, unknown>) { await this.audit.log({ actorId: p.id, tenant: slug, action: `attendance.${action}`, entity, entityId: id, details }); }

  async issueBadge(slug: string, p: Principal, b: any) {
    const st = await this.ped.getStudent(slug, uuid(b?.student_id, 'student_id'));
    this.ped.authorize(p, slug, 'absences:write', { studentId: st.id, classId: st.class_id ?? undefined });
    const kind = b.kind === 'rfid' ? 'rfid' : 'qr';
    let code: string;
    if (b.code !== undefined && b.code !== null && b.code !== '') { if (typeof b.code !== 'string' || !BADGE_CODE.test(b.code)) throw new BadRequestException('code: 8 to 64 letters, digits, - or _'); code = b.code; }
    else code = randomBytes(12).toString('base64url');
    const row = await this.tx(slug, async (q) => {
      await q("UPDATE student_badges SET active = FALSE, revoked_at = NOW() WHERE student_id = $1 AND kind = $2 AND active", [st.id, kind]);
      return (await q('INSERT INTO student_badges(student_id, code, kind, issued_by) VALUES ($1,$2,$3,$4) RETURNING *', [st.id, code, kind, p.id]))[0];
    });
    await this.log(slug, p, 'badge.issue', 'student_badge', row.id, { student_id: st.id, kind });
    return row;
  }
  async listBadges(slug: string, p: Principal, studentId: string) {
    const st = await this.ped.getStudent(slug, uuid(studentId, 'student_id'));
    this.ped.authorize(p, slug, 'absences:read', { studentId: st.id, classId: st.class_id ?? undefined });
    return this.tx(slug, (q) => q('SELECT id, student_id, code, kind, active, issued_at, revoked_at FROM student_badges WHERE student_id = $1 ORDER BY issued_at DESC', [st.id]));
  }
  /** SVG of the QR code of an active badge (printed on the student card). The QR holds only the opaque code. */
  async badgeQr(slug: string, p: Principal, id: string) {
    const r = await this.tx(slug, async (q) => (await q('SELECT b.code, b.active, b.student_id, s.class_id FROM student_badges b JOIN students s ON s.id = b.student_id WHERE b.id = $1', [uuid(id, 'id')]))[0]);
    if (!r) throw new NotFoundException('badge not found');
    this.ped.authorize(p, slug, 'absences:write', { studentId: r.student_id, classId: r.class_id ?? undefined });
    if (!r.active) throw new NotFoundException('badge revoked');
    return { svg: await QRCode.toString(r.code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
  }
  async revokeBadge(slug: string, p: Principal, id: string) {
    const r = await this.tx(slug, async (q) => (await q('SELECT b.id, b.student_id, s.class_id FROM student_badges b JOIN students s ON s.id = b.student_id WHERE b.id = $1', [uuid(id, 'id')]))[0]);
    if (!r) throw new NotFoundException('badge not found');
    this.ped.authorize(p, slug, 'absences:write', { studentId: r.student_id, classId: r.class_id ?? undefined });
    await this.tx(slug, (q) => q('UPDATE student_badges SET active = FALSE, revoked_at = NOW() WHERE id = $1', [r.id]));
    await this.log(slug, p, 'badge.revoke', 'student_badge', r.id);
    return { revoked: true };
  }

  /** One scan. With `starts_at` (start of the lesson or of the school day) the scan is classified; late and absent arrivals create an absence record. */
  async scan(slug: string, p: Principal, b: any) {
    if (typeof b?.code !== 'string' || !BADGE_CODE.test(b.code)) throw new BadRequestException('unknown badge');
    const badge = await this.tx(slug, async (q) => (await q('SELECT b.id, b.student_id, s.class_id, s.first_name, s.last_name FROM student_badges b JOIN students s ON s.id = b.student_id WHERE b.code = $1 AND b.active', [b.code]))[0]);
    if (!badge) throw new NotFoundException('unknown or revoked badge');
    this.ped.authorize(p, slug, 'absences:write', { studentId: badge.student_id, classId: badge.class_id ?? undefined });
    const at = isoOrNow(b.at); const period = b.period_index === undefined || b.period_index === null ? null : num(b.period_index, 'period_index', 0, 30);
    const direction = b.direction === 'out' ? 'out' : 'in';
    const rule = { graceMin: b.grace_min === undefined ? DEFAULT_SCAN_RULE.graceMin : num(b.grace_min, 'grace_min', 0, 120), absentAfterMin: b.absent_after_min === undefined ? DEFAULT_SCAN_RULE.absentAfterMin : num(b.absent_after_min, 'absent_after_min', 1, 600) };
    if (rule.absentAfterMin < rule.graceMin) throw new BadRequestException('absent_after_min must be at least grace_min');
    if (direction === 'in') {
      const dup = await this.tx(slug, async (q) => (await q("SELECT * FROM attendance_scans WHERE student_id = $1 AND on_date = $2 AND direction = 'in' AND period_index IS NOT DISTINCT FROM $3 LIMIT 1", [badge.student_id, day(at), period]))[0]);
      if (dup) return { ...dup, duplicate: true, student: `${badge.last_name} ${badge.first_name}` };
    }
    let status: 'present' | 'late' | 'absent' = 'present'; let minutesLate = 0;
    if (direction === 'in' && b.starts_at !== undefined && b.starts_at !== null) {
      if (typeof b.starts_at !== 'string' || Number.isNaN(Date.parse(b.starts_at))) throw new BadRequestException('starts_at must be a date and time');
      ({ status, minutesLate } = classifyScan(at, b.starts_at, rule));
    }
    let absenceId: string | null = null;
    if (status !== 'present') {
      try { absenceId = (await this.ped.recordAbsence(slug, p.id, { student_id: badge.student_id, on_date: day(at), period_index: period, kind: status === 'late' ? 'late' : 'absence', minutes_late: minutesLate }) as any).id; }
      catch (e) { if (!(e instanceof ConflictException)) throw e; }   // already recorded by hand: keep it
    }
    const row = await this.tx(slug, async (q) => (await q('INSERT INTO attendance_scans(student_id, badge_id, scanned_at, on_date, period_index, direction, status, minutes_late, absence_id, device, scanned_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
      [badge.student_id, badge.id, at, day(at), period, direction, status, minutesLate, absenceId, typeof b.device === 'string' ? b.device.slice(0, 80) : null, p.id]))[0]);
    return { ...row, duplicate: false, student: `${badge.last_name} ${badge.first_name}` };
  }

  /** Close the roll of a class for a day or lesson: every student without an arrival scan or an existing absence gets an absence. */
  async closeRoll(slug: string, p: Principal, b: any) {
    const classId = uuid(b?.class_id, 'class_id');
    this.ped.authorize(p, slug, 'absences:write', { classId });
    if (typeof b.on_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.on_date)) throw new BadRequestException('on_date must be YYYY-MM-DD');
    const period = b.period_index === undefined || b.period_index === null ? null : num(b.period_index, 'period_index', 0, 30);
    const missing: Array<{ id: string }> = await this.tx(slug, (q) => q(`SELECT s.id FROM students s WHERE s.class_id = $1
      AND NOT EXISTS (SELECT 1 FROM attendance_scans a WHERE a.student_id = s.id AND a.on_date = $2 AND a.direction = 'in' AND a.status <> 'absent' AND a.period_index IS NOT DISTINCT FROM $3)
      AND NOT EXISTS (SELECT 1 FROM absences x WHERE x.student_id = s.id AND x.on_date = $2 AND x.period_index IS NOT DISTINCT FROM $3)`, [classId, b.on_date, period]));
    const done: string[] = [];
    for (const m of missing) { await this.ped.recordAbsence(slug, p.id, { student_id: m.id, on_date: b.on_date, period_index: period, kind: 'absence' }); done.push(m.id); }
    await this.log(slug, p, 'roll.close', 'class', classId, { on_date: b.on_date, absent: done.length });
    return { absent: done.length, student_ids: done };
  }

  /** Scans of a class for a day (staff view of the live roll). */
  async roll(slug: string, p: Principal, classId: string, onDate: string) {
    this.ped.authorize(p, slug, 'absences:read', { classId: uuid(classId, 'class_id') });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate ?? '')) throw new BadRequestException('date must be YYYY-MM-DD');
    return this.tx(slug, (q) => q(`SELECT s.id AS student_id, s.first_name, s.last_name, a.status, a.minutes_late, a.scanned_at
      FROM students s LEFT JOIN LATERAL (SELECT * FROM attendance_scans WHERE student_id = s.id AND on_date = $2 AND direction = 'in' ORDER BY scanned_at LIMIT 1) a ON TRUE
      WHERE s.class_id = $1 ORDER BY s.last_name, s.first_name`, [classId, onDate]));
  }
}
