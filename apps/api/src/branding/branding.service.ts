import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { lockedViolations, normalizeHost, resolveBranding, resolveRules, validateBranding, validateRules, type Rules } from '@ecolemanager/shared';
import { AuditService } from '../core/audit.service';
import { sharedPool } from '../core/shared-pool';

type Q = (sql: string, params?: unknown[]) => Promise<any[]>;
const SLUG = /^[a-z0-9_]{2,40}$/;

/** White label: brand and rules of a school, inherited from its group of schools; custom domain per school. Stored in tenants.config (school) and school_groups (group). */
@Injectable()
export class BrandingService {
  constructor(private readonly audit: AuditService) {}

  /** Letterhead for generated PDFs (bulletins, receipts, diplomas): logo bytes (png/jpeg), colour and display name of the school. */
  async letterhead(slug: string): Promise<{ logo: Buffer | null; color: string | undefined; name: string | undefined }> {
    const b = (await this.own(slug)).branding;
    const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(b.logo_data ?? '');
    return { logo: m ? Buffer.from(m[2], 'base64') : null, color: b.primary_color || undefined, name: b.display_name || undefined };
  }
  private async root<T>(fn: (q: Q) => Promise<T>): Promise<T> {
    const c = await sharedPool()!.connect();
    try {
      await c.query('BEGIN'); await c.query("SELECT set_config('app.root_bypass', 'on', true)");
      const out = await fn(async (sql, params) => (await c.query(sql, params as unknown[])).rows);
      await c.query('COMMIT'); return out;
    } catch (e) { await c.query('ROLLBACK').catch(() => undefined); throw e; } finally { c.release(); }
  }
  private async row(where: 'slug' | 'custom_domain', value: string) {
    const r = (await this.root((q) => q(`SELECT t.slug, t.name, t.config, t.custom_domain, t.active, g.slug AS group_slug, g.name AS group_name, g.branding AS group_branding, g.rules AS group_rules
      FROM public.tenants t LEFT JOIN public.school_groups g ON g.id = t.group_id WHERE t.${where} = $1 AND t.deleted_at IS NULL`, [value])))[0];
    if (!r) throw new NotFoundException('unknown school');
    return r;
  }
  private shape(r: any) {
    const cfg = r.config ?? {};
    return { slug: r.slug, name: r.name, custom_domain: r.custom_domain, group: r.group_slug ? { slug: r.group_slug, name: r.group_name } : null,
      branding: resolveBranding(r.name, r.group_branding, cfg.branding), rules: resolveRules(r.group_rules, cfg.rules), locked: (r.group_rules?.locked ?? []) as string[] };
  }

  /** Public (login page, school website, QR pages): brand and the public switches of an active school. */
  async publicBySlug(slug: string) {
    if (!SLUG.test(slug ?? '')) throw new NotFoundException('unknown school');
    const r = await this.row('slug', slug); if (!r.active) throw new NotFoundException('unknown school');
    const s = this.shape(r); return { slug: s.slug, name: s.name, branding: s.branding, online_enrolment: s.rules.online_enrolment };
  }
  private domainCache = new Map<string, { ok: boolean; at: number }>();
  /** True when `host` is the custom domain of an active school (the root registers them): its web origin may call the API from the browser. */
  async isRegisteredDomain(host: string): Promise<boolean> {
    const h = normalizeHost(host ?? ''); if (!h) return false;
    const hit = this.domainCache.get(h); if (hit && Date.now() - hit.at < 60_000) return hit.ok;
    let ok = false;
    try { ok = !!(await this.root((q) => q('SELECT 1 FROM public.tenants WHERE custom_domain = $1 AND active AND deleted_at IS NULL', [h])))[0]; } catch { ok = false; }
    if (this.domainCache.size > 500) this.domainCache.clear();
    this.domainCache.set(h, { ok, at: Date.now() }); return ok;
  }
  async publicByHost(host: string) {
    const h = normalizeHost(host ?? ''); if (!h) throw new NotFoundException('unknown domain');
    const r = await this.row('custom_domain', h); if (!r.active) throw new NotFoundException('unknown domain');
    const s = this.shape(r); return { slug: s.slug, name: s.name, branding: s.branding, online_enrolment: s.rules.online_enrolment };
  }
  /** Effective rules of a school (used by the modules that honour them). */
  async rulesOf(slug: string) { return this.shape(await this.row('slug', slug)).rules; }

  async own(slug: string) {
    const r = await this.row('slug', slug); const s = this.shape(r);
    return { ...s, school_branding: r.config?.branding ?? {}, school_rules: r.config?.rules ?? { flags: {} }, group_rules: r.group_rules ?? null };
  }
  private async saveConfig(slug: string, patch: Record<string, unknown>) {
    const cur = (await this.row('slug', slug)).config ?? {};
    await this.root((q) => q('SELECT admin_update_tenant($1, NULL, $2::jsonb, NULL)', [slug, JSON.stringify({ ...cur, ...patch })]));
  }
  async setBranding(slug: string, actor: string, b: unknown) {
    const v = validateBranding(b); if (!v.ok) throw new BadRequestException(v.errors.join('; '));
    await this.saveConfig(slug, { branding: v.value });
    await this.audit.log({ actorId: actor, tenant: slug, action: 'branding.update', entity: 'tenant', entityId: slug, details: { fields: Object.keys(v.value), logo: !!v.value.logo_data } });
    return this.own(slug);
  }
  async setRules(slug: string, actor: string, b: unknown) {
    const v = validateRules(b); if (!v.ok) throw new BadRequestException(v.errors.join('; '));
    const r = await this.row('slug', slug);
    const bad = lockedViolations(r.group_rules as Rules | null, v.value);
    if (bad.length) throw new ConflictException(`locked by the group ${r.group_slug}: ${bad.join(', ')}`);
    await this.saveConfig(slug, { rules: { flags: v.value.flags ?? {} } });
    await this.audit.log({ actorId: actor, tenant: slug, action: 'rules.update', entity: 'tenant', entityId: slug, details: { flags: v.value.flags } });
    return this.own(slug);
  }

  // ---- platform (root super-admin) -----------------------------------------------------------------------------
  listGroups() { return this.root((q) => q('SELECT g.slug, g.name, g.branding, g.rules, (SELECT count(*)::int FROM public.tenants t WHERE t.group_id = g.id AND t.deleted_at IS NULL) AS schools FROM public.school_groups g ORDER BY g.name')); }
  async createGroup(actor: string, b: any) {
    const slug = typeof b?.slug === 'string' ? b.slug : ''; if (!SLUG.test(slug)) throw new BadRequestException('slug: 2-40 chars, a-z 0-9 _');
    if (typeof b?.name !== 'string' || !b.name.trim() || b.name.length > 120) throw new BadRequestException('name is required');
    const br = validateBranding(b.branding ?? {}); if (!br.ok) throw new BadRequestException(br.errors.join('; '));
    const ru = validateRules(b.rules ?? {}); if (!ru.ok) throw new BadRequestException(ru.errors.join('; '));
    try { await this.root((q) => q('INSERT INTO public.school_groups(slug, name, branding, rules) VALUES ($1,$2,$3::jsonb,$4::jsonb)', [slug, b.name.trim(), JSON.stringify(br.value), JSON.stringify(ru.value)])); }
    catch (e) { if ((e as any).code === '23505') throw new ConflictException('this group already exists'); throw e; }
    await this.audit.log({ actorId: actor, action: 'group.create', entity: 'school_group', entityId: slug });
    return { slug, name: b.name.trim(), branding: br.value, rules: ru.value, schools: 0 };
  }
  async updateGroup(actor: string, slug: string, b: any) {
    if (!SLUG.test(slug)) throw new NotFoundException('unknown group');
    const sets: string[] = []; const params: unknown[] = [slug];
    if (b?.name !== undefined) { if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) throw new BadRequestException('name is invalid'); params.push(b.name.trim()); sets.push(`name = $${params.length}`); }
    if (b?.branding !== undefined) { const v = validateBranding(b.branding); if (!v.ok) throw new BadRequestException(v.errors.join('; ')); params.push(JSON.stringify(v.value)); sets.push(`branding = $${params.length}::jsonb`); }
    if (b?.rules !== undefined) { const v = validateRules(b.rules); if (!v.ok) throw new BadRequestException(v.errors.join('; ')); params.push(JSON.stringify(v.value)); sets.push(`rules = $${params.length}::jsonb`); }
    if (!sets.length) throw new BadRequestException('nothing to update');
    const n = await this.root((q) => q(`UPDATE public.school_groups SET ${sets.join(', ')} WHERE slug = $1 RETURNING slug`, params));
    if (!n.length) throw new NotFoundException('unknown group');
    await this.audit.log({ actorId: actor, action: 'group.update', entity: 'school_group', entityId: slug });
    return (await this.listGroups()).find((g: any) => g.slug === slug);
  }
  async setMember(actor: string, school: string, group: string | null) {
    if (!SLUG.test(school)) throw new NotFoundException('unknown school');
    try { await this.root((q) => q('SELECT admin_set_tenant_group($1, $2)', [school, group])); }
    catch (e) { const m = (e as Error).message; if (m.includes('unknown')) throw new NotFoundException(m); throw e; }
    await this.audit.log({ actorId: actor, tenant: school, action: group ? 'group.member.add' : 'group.member.remove', entity: 'tenant', entityId: school, details: { group } });
    return { school, group };
  }
  async setDomain(actor: string, school: string, domain: unknown) {
    if (!SLUG.test(school)) throw new NotFoundException('unknown school');
    const d = domain === null || domain === '' ? null : normalizeHost(String(domain)); if (domain && !d) throw new BadRequestException('domain must be a host name such as ecole.example.com');
    try { await this.root((q) => q('SELECT admin_set_tenant_domain($1, $2)', [school, d])); }
    catch (e) { if ((e as any).code === '23505') throw new ConflictException('this domain belongs to another school'); if ((e as Error).message.includes('unknown')) throw new NotFoundException('unknown school'); throw e; }
    await this.audit.log({ actorId: actor, tenant: school, action: 'domain.set', entity: 'tenant', entityId: school, details: { domain: d } });
    return { school, domain: d };
  }
}
