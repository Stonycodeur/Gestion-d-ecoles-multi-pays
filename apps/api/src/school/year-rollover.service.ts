import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { YEAR_LABEL } from '@ecolemanager/shared';
import { AuditService } from '../core/audit.service';
import { sharedPool } from '../core/shared-pool';
import { TenantDb } from '../pedagogy/tenant-db.service';
import { PaymentsService } from '../payments/payments.service';
import { SchoolYearsService } from './school-years.service';

/** Moves the students of a school year to the next one: promotion to the next level of the country's education system, repeaters kept at their level (class-council decision),
 *  last level of the cycle graduated, and the enrolment invoice of the new year issued when the payment module has a fee plan for the new class. Safe to run twice. */
@Injectable()
export class YearRolloverService {
  constructor(private readonly db: TenantDb, private readonly years: SchoolYearsService, private readonly pay: PaymentsService, private readonly audit: AuditService) {}

  async promote(slug: string, actor: string, to: string, b: any) {
    if (!YEAR_LABEL.test(to)) throw new BadRequestException('school year must look like 2026-2027');
    const list = (await this.years.list(slug)) as { label: string }[];
    if (!list.some((y) => y.label === to)) throw new NotFoundException('open this school year first');
    const from = typeof b?.from === 'string' ? b.from : list.map((y) => y.label).filter((l) => l < to).sort().pop();
    if (!from || !YEAR_LABEL.test(from)) throw new BadRequestException('no previous school year to move students from');
    if (from === to) throw new BadRequestException('from and to must differ');
    const p = sharedPool(); if (!p) throw new BadRequestException('database unavailable');
    const t = (await p.query('SELECT country_code, school_type FROM tenants WHERE slug = $1', [slug])).rows[0]; if (!t) throw new NotFoundException('unknown school');
    const levels: string[] = (await p.query('SELECT levels FROM education_systems WHERE country_code = $1 AND school_type = $2', [t.country_code, t.school_type])).rows[0]?.levels ?? [];
    const useCouncil = b?.apply_council !== false;

    const moved = await this.db.run(slug, async (q) => {
      const hasCouncil = useCouncil && !!(await q("SELECT to_regclass('council_decisions') AS r"))[0]?.r;
      const classes = (await q('SELECT id, name, level_code, section FROM classes WHERE school_year = $1 ORDER BY name', [from])) as { id: string; name: string; level_code: string; section: string | null }[];
      const out = { promoted: 0, repeated: 0, graduated: 0, skipped: 0, ids: [] as string[] };
      const target = async (name: string, level: string, section: string | null) => {
        const ex = (await q('SELECT id FROM classes WHERE school_year = $1 AND level_code = $2 AND section IS NOT DISTINCT FROM $3 ORDER BY name LIMIT 1', [to, level, section]))[0];
        if (ex) return ex.id as string;
        const ins = (await q('INSERT INTO classes(name, level_code, section, school_year) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [name, level, section, to]))[0];
        return (ins ?? (await q('SELECT id FROM classes WHERE school_year = $1 AND name = $2', [to, name]))[0]).id as string;
      };
      for (const c of classes) {
        const i = levels.indexOf(c.level_code);
        const students = (await q("SELECT id FROM students WHERE class_id = $1 AND status IN ('enrolled','active') ORDER BY last_name, first_name", [c.id])) as { id: string }[];
        if (!students.length) continue;
        const repeat = new Set<string>();
        if (hasCouncil) {
          const rows = (await q(`SELECT d.student_id FROM council_decisions d JOIN class_councils k ON k.id = d.council_id
            WHERE k.class_id = $1 AND k.status = 'validated' AND d.decision = 'repeat'`, [c.id])) as { student_id: string }[];
          for (const r of rows) repeat.add(r.student_id);
        }
        if (i < 0) { out.skipped += students.length; continue; }                                       // level unknown to the education system: left for a manual move
        const next = levels[i + 1];
        for (const s of students) {
          if (repeat.has(s.id)) {
            await q("UPDATE students SET class_id = $1, status = 'active' WHERE id = $2", [await target(c.name, c.level_code, c.section), s.id]); out.repeated++; out.ids.push(s.id);
          } else if (next === undefined) {
            await q("UPDATE students SET status = 'graduated' WHERE id = $1", [s.id]); out.graduated++;
          } else {
            await q("UPDATE students SET class_id = $1, status = 'active' WHERE id = $2", [await target(c.name.replace(c.level_code, next), next, c.section), s.id]); out.promoted++; out.ids.push(s.id);
          }
        }
      }
      return out;
    });

    let invoices = 0;
    if (b?.invoice !== false) for (const id of moved.ids) { try { if (await this.pay.invoiceOnEnrollment(slug, actor, id)) invoices++; } catch { /* no fee plan or payment module off: no invoice for this student */ } }
    const result = { from, to, promoted: moved.promoted, repeated: moved.repeated, graduated: moved.graduated, skipped: moved.skipped, invoices };
    await this.audit.log({ actorId: actor, tenant: slug, action: 'school_year.promote', entity: 'school_year', details: result });
    return result;
  }
}
