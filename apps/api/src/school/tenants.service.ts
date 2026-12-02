import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { poolConfig } from '../core/db-config';
import { Pool } from 'pg';
import { AuditService } from '../core/audit.service';
import { GeoService } from '../geo/geo.service';
import { ModulesService } from '../modules/modules.service';
import { profileOf, resolveRules } from '@ecolemanager/shared';
import { SchoolYearsService } from './school-years.service';

const TYPES = ['primary', 'college', 'lycee', 'university'];

/** School management for the root super-admin (spec 6.2). Creation runs through SECURITY DEFINER functions (see 080_tenants_admin.sql). */
@Injectable()
export class TenantsService {
  private pool?: Pool;
  async onModuleDestroy() { await this.pool?.end().catch(() => undefined); }
  constructor(private readonly audit: AuditService, private readonly geo: GeoService, private readonly modules: ModulesService, private readonly years: SchoolYearsService) {}
  private get db(): Pool {
    if (!this.pool) {
      if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
      this.pool = new Pool(poolConfig());
    }
    return this.pool;
  }
  private async root<T>(fn: (q: (sql: string, params?: unknown[]) => Promise<any[]>) => Promise<T>): Promise<T> {
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.root_bypass', 'on', true)");
      const out = await fn(async (sql, params) => (await c.query(sql, params as unknown[])).rows);
      await c.query('COMMIT');
      return out;
    } catch (e) { await c.query('ROLLBACK').catch(() => undefined); throw e; } finally { c.release(); }
  }

  /** Public directory: active schools only, nothing private (no config, no ids). */
  async directory(country?: string, q?: string, type?: string, slug?: string) {
    if (slug !== undefined && slug !== '' && !/^[a-z0-9_]{2,40}$/.test(slug)) throw new BadRequestException('invalid school code');
    if (country !== undefined && country !== '' && !/^[A-Za-z]{2}$/.test(country)) throw new BadRequestException('country must be an ISO code');
    if (type !== undefined && type !== '' && !TYPES.includes(type)) throw new BadRequestException(`type must be one of ${TYPES.join(', ')}`);
    const rows = await this.root((qq) => qq(`SELECT t.slug, t.name, t.school_type, t.country_code, t.region, t.city, t.config, g.rules AS group_rules FROM public.tenants t LEFT JOIN public.school_groups g ON g.id = t.group_id WHERE t.active AND t.deleted_at IS NULL
      AND ($4::text IS NULL OR t.slug = $4) AND ($1::text IS NULL OR t.country_code = $1) AND ($2::text IS NULL OR t.school_type = $2) AND ($3::text IS NULL OR lower(t.name) LIKE $3 OR lower(coalesce(t.city,'')) LIKE $3)
      ORDER BY t.name LIMIT 200`, [country ? country.toUpperCase() : null, type || null, q ? `%${q.toLowerCase().replace(/[%_]/g, '')}%` : null, slug || null]));
    // rule public_directory (white label): a school may opt out of the listing; its own page stays reachable by its code
    return rows.filter((r: any) => slug || resolveRules(r.group_rules, r.config?.rules).public_directory).map(({ group_rules, ...r }: any) => r);
  }
  async countsByCountry(): Promise<Record<string, number>> {
    const rows = await this.root((qq) => qq('SELECT country_code, COUNT(*)::int AS n FROM public.tenants WHERE active AND deleted_at IS NULL GROUP BY country_code'));
    return Object.fromEntries(rows.map((r: any) => [r.country_code, r.n]));
  }
  /** What the school chose on top of its level: hidden pages, pages brought back, vocabulary overrides. Stored in tenants.config. */
  async setProfile(slug: string, actor: string, patch: { hidden?: string[]; shown?: string[]; vocabulary?: Record<string, { fr?: string; en?: string }> }) {
    const cur = (await this.get(slug)).config ?? {};
    const next = { ...cur, ...(patch.hidden ? { hidden: patch.hidden } : {}), ...(patch.shown ? { shown: patch.shown } : {}), ...(patch.vocabulary ? { vocabulary: patch.vocabulary } : {}) };
    await this.root((q) => q('SELECT admin_update_tenant($1, NULL, $2::jsonb, NULL)', [slug, JSON.stringify(next)]));
    await this.audit.log({ actorId: actor, tenant: slug, action: 'school.profile.update', entity: 'tenant', entityId: slug });
    return next;
  }
  list() { return this.root((q) => q('SELECT id, slug, name, school_type, country_code, continent_code, region, city, active, created_at, custom_domain FROM public.tenants WHERE deleted_at IS NULL ORDER BY name')); }
  /** Countries of the referential (the ones a school can be created in), with their currency and grading scales. */
  activated() { return this.root((q) => q('SELECT c.code, c.name_fr, c.name_en, c.currency, c.is_sample, (SELECT count(*)::int FROM public.tenants t WHERE t.country_code = c.code AND t.deleted_at IS NULL) AS schools FROM public.countries c ORDER BY c.name_en')); }

  /** Activates any country of the world: its reference rows (education system, scales, calendar) are cloned from a grading model. Idempotent. */
  async activateCountry(actor: string, iso: string, b: any) {
    const c = this.geo.country(iso);
    const model = ['numeric', 'letters', 'percent'].includes(b?.model) ? b.model : 'numeric';
    const locale = ['fr', 'en', 'ar'].includes(b?.locale) ? b.locale : 'fr';
    const languages = locale === 'fr' ? ['fr', 'en'] : locale === 'en' ? ['en', 'fr'] : ['ar', 'fr', 'en'];
    const created = await this.root(async (q) => (await q('SELECT admin_ensure_country($1,$2,$3,$4,$5,$6,$7,$8) AS created', [c.c, c.fr, c.n, c.cur, c.tz, languages, locale, model]))[0].created as boolean);
    if (created) await this.audit.log({ actorId: actor, action: 'country.activate', entity: 'country', entityId: c.c, details: { model, locale } });
    return { code: c.c, created, model };
  }
  async get(slug: string) {
    const r = await this.root((q) => q('SELECT id, slug, name, school_type, country_code, continent_code, region, city, config, active, created_at FROM public.tenants WHERE slug = $1', [slug]));
    if (!r.length) throw new NotFoundException('unknown tenant');
    return r[0];
  }

  /** Creation assistant: the scales the country offers for this type of school, with the country default pre-selected. */
  proposals(country: string, schoolType: string) {
    if (!/^[A-Z]{2}$/.test(country) || !TYPES.includes(schoolType)) throw new BadRequestException('country (ISO code) and school_type are required');
    return this.root(async (q) => {
      const es = (await q('SELECT cycle, label_fr, label_en, levels, national_exam, grading_scale_code, period_type FROM public.education_systems WHERE country_code = $1 AND school_type = $2', [country, schoolType]))[0];
      if (!es) throw new NotFoundException('this country has no education system for this school type');
      const scales = await q('SELECT code, type, min_value, max_value, step, decimals, pass_mark, display_format FROM public.grading_scales WHERE country_code = $1 ORDER BY code', [country]);
      return { education_system: es, default_scale: es.grading_scale_code, scales };
    });
  }

  async create(actor: string, b: any) {
    const slug = typeof b?.slug === 'string' ? b.slug : '';
    if (!/^[a-z0-9_]{2,40}$/.test(slug)) throw new BadRequestException('slug: 2-40 chars, a-z 0-9 _');
    if (typeof b?.name !== 'string' || !b.name.trim() || b.name.length > 200) throw new BadRequestException('name is required');
    if (!TYPES.includes(b?.school_type)) throw new BadRequestException(`school_type must be one of ${TYPES.join(', ')}`);
    const country = typeof b?.country_code === 'string' ? b.country_code.toUpperCase() : '';
    const config = b?.config && typeof b.config === 'object' && !Array.isArray(b.config) ? b.config : {};
    if (JSON.stringify(config).length > 20000) throw new BadRequestException('config too large');
    const text = (v: unknown, what: string) => { if (v === undefined || v === null || v === '') return ''; if (typeof v !== 'string' || v.length > 120) throw new BadRequestException(`${what} is invalid`); return v.trim(); };
    const region = text(b?.region, 'region'); const city = text(b?.city, 'city');
    await this.years.resolve(country, b?.school_year);   // refuse a school year the country's calendar does not allow before anything is created
    let continent = '';
    try { continent = this.geo.country(country).k; } catch { /* a country outside the dataset (e.g. the sample country XL) has no continent */ }
    const id = await this.root(async (q) => {
      if (!(await q('SELECT 1 FROM public.countries WHERE code = $1', [country])).length) throw new BadRequestException('unknown country_code: activate the country first (POST /geo/countries/:iso/activate)');
      if (b.grading_scale_code) {
        const es = (await q('SELECT cycle FROM public.education_systems WHERE country_code = $1 AND school_type = $2', [country, b.school_type]))[0];
        if (!es) throw new BadRequestException('this country has no education system for this school type');
        if (!(await q('SELECT 1 FROM public.grading_scales WHERE country_code = $1 AND code = $2', [country, b.grading_scale_code])).length) throw new BadRequestException('scale not allowed for this country');
      }
      try {
        const newId = (await q('SELECT admin_create_tenant($1,$2,$3,$4,$5) AS id', [slug, b.name.trim(), b.school_type, country, JSON.stringify(config)]))[0].id as string;
        await q("SELECT set_config('app.root_bypass', 'on', true)");   // re-asserted: observed to be cleared once a SECURITY DEFINER function with its own SET clause has run
        await q('SELECT admin_set_tenant_location($1,$2,$3,$4)', [slug, continent, region, city]);
        if (b.grading_scale_code) {
          const es = (await q('SELECT cycle FROM public.education_systems WHERE country_code = $1 AND school_type = $2', [country, b.school_type]))[0];
          await q('INSERT INTO public.tenant_settings(tenant_id, cycle, grading_scale_code, effective_from) VALUES ($1,$2,$3,CURRENT_DATE)', [newId, es.cycle, b.grading_scale_code]);
        }
        return newId;
      } catch (e) { if ((e as { code?: string }).code === '23505') throw new ConflictException('a school with this slug already exists'); throw e; }
    });
    // The first school year: the country calendar's default, or the one chosen at creation (e.g. "2026-2027").
    await this.years.ensureFirst(slug, country, actor, b?.school_year);
    await this.audit.log({ actorId: actor, action: 'tenant.create', entity: 'tenant', entityId: id, details: { slug, country, region, city, school_type: b.school_type } });
    // Recommended modules for the level, when asked: the school starts with a working public site, payments, OAA... and can switch any off.
    if (b.with_default_modules === true) for (const m of profileOf(b.school_type).modules) if (this.modules.registry.has(m)) this.modules.registry.enable(slug, m, {});
    return this.get(slug);
  }

  // ----- trash: a deleted school is deactivated and hidden, kept until restored or purged (the isolated schema is dropped only on purge)
  trashed() { return this.root((q) => q('SELECT slug, name, country_code, city, deleted_at, deleted_by FROM public.tenants WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC')); }
  private async trashOp(sql: string, params: unknown[]) {
    try { await this.root((q) => q(sql, params)); }
    catch (e) { const m = String((e as Error).message); if (/unknown tenant|not in the trash/.test(m)) throw new NotFoundException(m); throw e; }
  }
  async trash(actor: string, slug: string) {
    await this.trashOp('SELECT admin_trash_tenant($1,$2)', [slug, actor]);
    await this.audit.log({ actorId: actor, action: 'tenant.trash', entity: 'tenant', details: { slug } });
    return { trashed: true };
  }
  async restore(actor: string, slug: string) {
    await this.trashOp('SELECT admin_restore_tenant($1)', [slug]);
    await this.audit.log({ actorId: actor, action: 'tenant.restore', entity: 'tenant', details: { slug } });
    return { restored: true };
  }
  /** Definitive removal of a school already in the trash: the person must type its code. */
  async purge(actor: string, slug: string, confirm: unknown) {
    if (confirm !== slug) throw new BadRequestException('confirm must repeat the school code');
    await this.trashOp('SELECT admin_purge_tenant($1)', [slug]);
    await this.audit.log({ actorId: actor, action: 'tenant.purge', entity: 'tenant', details: { slug } });
    return { purged: true };
  }

  /** Overview for the root console: counters and the latest audited actions. */
  async overview() {
    return this.root(async (q) => {
      const c = (await q(`SELECT (SELECT count(*)::int FROM public.tenants WHERE deleted_at IS NULL) AS schools, (SELECT count(*)::int FROM public.tenants WHERE active AND deleted_at IS NULL) AS active_schools,
        (SELECT count(*)::int FROM public.countries) AS countries, (SELECT count(*)::int FROM public.users) AS accounts`))[0];
      const audit = await q('SELECT * FROM admin_recent_audit(25)');
      return { ...c, world: this.geo.stats(), audit };
    });
  }

  async update(actor: string, slug: string, b: any) {
    const name = b?.name === undefined ? null : typeof b.name === 'string' && b.name.trim() && b.name.length <= 200 ? b.name.trim() : (() => { throw new BadRequestException('invalid name'); })();
    const config = b?.config === undefined ? null : b.config && typeof b.config === 'object' && !Array.isArray(b.config) ? b.config : (() => { throw new BadRequestException('config must be an object'); })();
    const active = b?.active === undefined ? null : typeof b.active === 'boolean' ? b.active : (() => { throw new BadRequestException('active must be boolean'); })();
    try { await this.root((q) => q('SELECT admin_update_tenant($1,$2,$3,$4)', [slug, name, config ? JSON.stringify(config) : null, active])); }
    catch (e) { if (/unknown tenant/.test(String((e as Error).message))) throw new NotFoundException('unknown tenant'); throw e; }
    await this.audit.log({ actorId: actor, action: active === false ? 'tenant.deactivate' : 'tenant.update', entity: 'tenant', details: { slug } });
    return this.get(slug);
  }
}
