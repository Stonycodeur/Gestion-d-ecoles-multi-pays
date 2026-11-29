import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { YEAR_LABEL, defaultYear, nextYearLabel, yearFromStart, type CalendarPeriod, type SchoolYear } from '@ecolemanager/shared';
import { AuditService } from '../core/audit.service';
import { sharedPool } from '../core/shared-pool';
import { TenantDb } from '../pedagogy/tenant-db.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** School years: every school has a current year (default from the country calendar, or chosen at creation); opening a new one starts with fresh data. */
@Injectable()
export class SchoolYearsService {
  constructor(private readonly audit: AuditService, private readonly db: TenantDb) {}
  private pool() { const p = sharedPool(); if (!p) throw new BadRequestException('database unavailable'); return p; }

  /** The default year of a country, computed from its academic calendar. */
  async defaultFor(country: string, startYear?: number): Promise<SchoolYear> {
    const r = (await this.pool().query('SELECT periods FROM academic_calendars WHERE country_code = $1 ORDER BY label LIMIT 1', [country])).rows[0];
    const periods = (r?.periods ?? [{ code: 'T1', start_month: 9, end_month: 6 }]) as CalendarPeriod[];
    return startYear ? yearFromStart(periods, startYear) : defaultYear(periods);
  }
  private async countryOf(slug: string): Promise<{ country: string; type: string }> {
    const r = (await this.pool().query('SELECT country_code, school_type FROM tenants WHERE slug = $1 AND deleted_at IS NULL', [slug])).rows[0];
    if (!r) throw new NotFoundException('unknown school');
    return { country: r.country_code, type: r.school_type };
  }

  /** At school creation: the first year, default or chosen ("2026-2027"). */
  /** The year to start with: the one chosen (checked against the country calendar) or the calendar's default. */
  async resolve(country: string, chosen?: unknown): Promise<SchoolYear> {
    if (chosen === undefined || chosen === null || chosen === '') return this.defaultFor(country);
    if (typeof chosen !== 'string' || !YEAR_LABEL.test(chosen)) throw new BadRequestException('school_year must look like 2026-2027');
    const y = await this.defaultFor(country, Number(chosen.slice(0, 4)));
    if (y.label !== chosen) throw new BadRequestException(`this country's calendar gives ${y.label} for a year starting in ${chosen.slice(0, 4)}`);
    return y;
  }
  async ensureFirst(slug: string, country: string, actor: string, chosen?: unknown) {
    const y = await this.resolve(country, chosen);
    await this.pool().query("INSERT INTO school_years(tenant_slug, label, starts_on, ends_on, status, is_current, created_by) VALUES ($1,$2,$3,$4,'current',TRUE,$5) ON CONFLICT DO NOTHING", [slug, y.label, y.starts_on, y.ends_on, actor]);
    return y;
  }

  async list(slug: string) {
    return (await this.pool().query("SELECT label, to_char(starts_on,'YYYY-MM-DD') AS starts_on, to_char(ends_on,'YYYY-MM-DD') AS ends_on, status, is_current FROM school_years WHERE tenant_slug = $1 ORDER BY starts_on DESC", [slug])).rows;
  }
  /** Current school year; a school that predates this feature gets its default created on first use. */
  async current(slug: string): Promise<{ label: string; starts_on: string; ends_on: string }> {
    const r = (await this.list(slug)).find((y: any) => y.is_current);
    if (r) return r;
    const { country } = await this.countryOf(slug);
    const y = await this.ensureFirst(slug, country, 'system');
    return { label: y.label, starts_on: y.starts_on, ends_on: y.ends_on };
  }

  /** Opens a school year. `make_current` switches to it (the previous one is closed); `copy_classes` carries the classes over, promoted to the next level of the country's education system. */
  async open(slug: string, actor: string, b: any) {
    const { country, type } = await this.countryOf(slug);
    const label = typeof b?.label === 'string' ? b.label : nextYearLabel((await this.current(slug)).label);
    if (!YEAR_LABEL.test(label)) throw new BadRequestException('label must look like 2026-2027');
    let { starts_on, ends_on } = await this.defaultFor(country, Number(label.slice(0, 4)));
    if (b?.starts_on !== undefined || b?.ends_on !== undefined) {
      if (!DATE.test(b?.starts_on ?? '') || !DATE.test(b?.ends_on ?? '') || b.ends_on <= b.starts_on) throw new BadRequestException('starts_on and ends_on must be dates (YYYY-MM-DD), the end after the start');
      starts_on = b.starts_on; ends_on = b.ends_on;
    }
    const before = await this.current(slug);
    try { await this.pool().query("INSERT INTO school_years(tenant_slug, label, starts_on, ends_on, status, is_current, created_by) VALUES ($1,$2,$3,$4,'upcoming',FALSE,$5)", [slug, label, starts_on, ends_on, actor]); }
    catch (e) { if ((e as { code?: string }).code === '23505') throw new ConflictException('this school year already exists'); throw e; }
    let copied = 0;
    if (b?.copy_classes === true) copied = await this.copyClasses(slug, type, country, before.label, label, b?.promote !== false);
    if (b?.make_current === true) await this.setCurrent(slug, actor, label);
    await this.audit.log({ actorId: actor, tenant: slug, action: 'school_year.open', entity: 'school_year', details: { label, copied, make_current: b?.make_current === true } });
    return { label, starts_on, ends_on, copied_classes: copied };
  }

  async setCurrent(slug: string, actor: string, label: string) {
    const p = this.pool(); const c = await p.connect();
    try {
      await c.query('BEGIN');
      const ex = (await c.query('SELECT 1 FROM school_years WHERE tenant_slug = $1 AND label = $2', [slug, label])).rows.length;
      if (!ex) { await c.query('ROLLBACK'); throw new NotFoundException('unknown school year'); }
      await c.query("UPDATE school_years SET is_current = FALSE, status = 'closed' WHERE tenant_slug = $1 AND is_current AND label <> $2", [slug, label]);
      await c.query("UPDATE school_years SET is_current = TRUE, status = 'current' WHERE tenant_slug = $1 AND label = $2", [slug, label]);
      await c.query('COMMIT');
    } catch (e) { try { await c.query('ROLLBACK'); } catch { /* already rolled back */ } throw e; } finally { c.release(); }
    await this.audit.log({ actorId: actor, tenant: slug, action: 'school_year.set_current', entity: 'school_year', details: { label } });
    return { label, is_current: true };
  }

  private async copyClasses(slug: string, type: string, country: string, from: string, to: string, promote: boolean): Promise<number> {
    const levels: string[] = promote ? ((await this.pool().query('SELECT levels FROM education_systems WHERE country_code = $1 AND school_type = $2', [country, type])).rows[0]?.levels ?? []) : [];
    return this.db.run(slug, async (q) => {
      const rows = await q('SELECT name, level_code, section FROM classes WHERE school_year = $1', [from]);
      let n = 0;
      for (const c of rows as { name: string; level_code: string; section: string | null }[]) {
        const i = levels.indexOf(c.level_code);
        if (promote && i === levels.length - 1 && i >= 0) continue;                 // last level of the cycle: nobody to carry over
        const level = promote && i >= 0 ? levels[i + 1] : c.level_code;
        const name = promote && i >= 0 ? c.name.replace(c.level_code, level) : c.name;
        const ins = await q('INSERT INTO classes(name, level_code, section, school_year) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [name, level, c.section, to]);
        n += ins.length;
      }
      return n;
    });
  }
}
