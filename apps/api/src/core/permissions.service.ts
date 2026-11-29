import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { NON_GRANTABLE, ROLE_PERMISSIONS, permissionLabel, permissionGroupLabel, allPermissions, effectivePermissions, principalHas, setRoleOverrides, type Principal, type RoleCode, type RoleOverrides } from '@ecolemanager/shared';
import { sharedPool } from './shared-pool';
import { AuditService } from './audit.service';

export const CUSTOM_BASES = ['admin', 'head', 'teacher', 'education_assistant', 'accountant', 'student', 'guardian', 'inspector'];

export const ROLE_META: Record<string, { fr: string; en: string; scope: string; editable: boolean; hidden?: boolean }> = {
  root_super_admin: { fr: 'Super-Admin racine', en: 'Root Super-Admin', scope: 'global', editable: false },
  country_super_admin: { fr: 'Super-Admin du pays', en: 'Country Super-Admin', scope: 'country', editable: true },
  tenant_super_admin: { fr: 'Admin d’école (ancien nom)', en: 'School admin (former name)', scope: 'tenant', editable: true, hidden: true },
  admin: { fr: 'Administrateur d’école', en: 'School administrator', scope: 'tenant', editable: true },
  head: { fr: 'Directeur / Proviseur / Doyen', en: 'Head / Principal / Dean', scope: 'tenant', editable: true },
  teacher: { fr: 'Professeur', en: 'Teacher', scope: 'tenant', editable: true },
  education_assistant: { fr: 'Assistant d’éducation', en: 'Education assistant', scope: 'tenant', editable: true },
  accountant: { fr: 'Comptable / Intendance', en: 'Accountant / Bursar', scope: 'tenant', editable: true },
  student: { fr: 'Élève / Étudiant', en: 'Student', scope: 'tenant', editable: true },
  guardian: { fr: 'Parent / Tuteur', en: 'Parent / Guardian', scope: 'tenant', editable: true },
  inspector: { fr: 'Inspecteur (accès limité dans le temps)', en: 'Inspector (time-limited access)', scope: 'tenant', editable: true },
  visitor: { fr: 'Visiteur', en: 'Visitor', scope: 'none', editable: false },
};

/** Permissions of the roles. The defaults are data in packages/shared/src/rbac.ts; the root super-admin can grant or revoke any permission per role (kept in
 *  role_permission_overrides) and the change applies at once, platform-wide. The root keeps every right and 'tenants:manage' can never be granted. */
@Injectable()
export class PermissionsService {
  private mem: { country_code: string; role_code: string; permission: string; granted: boolean }[] = [];
  private customRoles: { country_code: string; code: string; label_fr: string; label_en: string; base_role: string }[] = [];
  private customPerms = new Map<string, string[]>();   // `${country}:${code}` -> permissions of that custom role
  private userCustom = new Map<string, { tenant: string; country: string; role: string }>();
  private loadedAt = 0;
  private userOv = new Map<string, { tenant: string; grant: string[]; revoke: string[] }>();
  private countryAdmins = new Map<string, string>();
  private tenantCountries = new Map<string, { c: string | null; at: number }>();
  private flags = new Map<string, { tenant: string; must_change_password: boolean; locked: boolean; locked_reason: string | null; flagged_at: string }>();
  constructor(private readonly audit: AuditService) {}

  /** Called by the guard before each decision (at most one query every 5 s). A failing load keeps the last known rules. */
  async refresh(force = false): Promise<void> {
    if (!force && Date.now() - this.loadedAt < 5000) return;
    this.loadedAt = Date.now();
    try {
      const p = sharedPool();
      const rows = p ? (await p.query('SELECT country_code, role_code, permission, granted FROM role_permission_overrides')).rows as typeof this.mem : this.mem;
      const o: RoleOverrides = {}; const byCountry: Record<string, RoleOverrides> = {}; const cp = new Map<string, string[]>();
      const customCodes = new Set(p ? (await p.query('SELECT country_code, code FROM custom_roles')).rows.map((r: any) => `${r.country_code}:${r.code}`) : this.customRoles.map((r) => `${r.country_code}:${r.code}`));
      for (const r of rows) {
        const key = `${r.country_code}:${r.role_code}`;
        if (customCodes.has(key)) { if (r.granted) cp.set(key, [...(cp.get(key) ?? []), r.permission]); continue; }
        const t = r.country_code ? (byCountry[r.country_code] ??= {}) : o;
        const e = (t[r.role_code as RoleCode] ??= { grant: [], revoke: [] }); (r.granted ? e.grant : e.revoke).push(r.permission);
      }
      for (const k of customCodes) if (!cp.has(k)) cp.set(k, []);
      setRoleOverrides(o, byCountry); this.customPerms = cp;
      if (p) {
        this.customRoles = (await p.query('SELECT country_code, code, label_fr, label_en, base_role FROM custom_roles ORDER BY created_at')).rows;
        const uc = new Map<string, { tenant: string; country: string; role: string }>();
        for (const r of (await p.query('SELECT user_id, tenant_slug, country_code, role_code FROM user_custom_roles')).rows) uc.set(r.user_id, { tenant: r.tenant_slug, country: r.country_code, role: r.role_code });
        this.userCustom = uc;
      }
      if (p) {
        const ov = new Map<string, { tenant: string; grant: string[]; revoke: string[] }>();
        for (const r of (await p.query('SELECT user_id, tenant_slug, permission, granted FROM user_permission_overrides')).rows) { const e = ov.get(r.user_id) ?? { tenant: r.tenant_slug, grant: [], revoke: [] }; (r.granted ? e.grant : e.revoke).push(r.permission); ov.set(r.user_id, e); }
        this.userOv = ov;
        const ca = new Map<string, string>();
        for (const r of (await p.query('SELECT user_id::text AS user_id, country_code FROM country_admins')).rows) ca.set(r.user_id, r.country_code);
        this.countryAdmins = ca;
        const fl = new Map<string, { tenant: string; must_change_password: boolean; locked: boolean; locked_reason: string | null; flagged_at: string }>();
        for (const r of (await p.query('SELECT user_id, tenant_slug, must_change_password, locked, locked_reason, flagged_at FROM user_flags WHERE must_change_password OR locked')).rows) fl.set(r.user_id, { tenant: r.tenant_slug, must_change_password: r.must_change_password, locked: r.locked, locked_reason: r.locked_reason, flagged_at: new Date(r.flagged_at).toISOString() });
        this.flags = fl;
      }
    } catch { /* keep the previous rules */ }
  }

  // ---- country super-admin --------------------------------------------------------------------------------------------------------------------------
  /** The country this person administers (from the database, refreshed every few seconds), or undefined. */
  countryOf(id: string): string | undefined { return this.countryAdmins.get(id); }
  /** Country of a school (cached 30 s); null when the school is unknown. */
  async tenantCountry(slug: string): Promise<string | null> {
    const hit = this.tenantCountries.get(slug); if (hit && Date.now() - hit.at < 30000) return hit.c;
    const p = sharedPool(); let c: string | null = null;
    if (p) { try { c = (await p.query('SELECT country_code FROM tenants WHERE slug = $1 AND deleted_at IS NULL', [slug])).rows[0]?.country_code ?? null; } catch { c = null; } }
    this.tenantCountries.set(slug, { c, at: Date.now() }); return c;
  }

  // ---- one person -------------------------------------------------------------------------------------------------------------------------------
  /** Puts this person's own grants and withdrawals on the principal (only inside the school they were set for). */
  applyTo(p: Principal, tenant: string | undefined): void {
    const c = this.userCustom.get(p.id);
    if (c && c.tenant === tenant) {
      // a custom role of the country: the person keeps the scope rules of its base role; the rights are those of the custom role
      const def = this.customRoles.find((r) => r.country_code === c.country && r.code === c.role);
      if (def) {
        const mine = this.customPerms.get(`${c.country}:${c.role}`) ?? []; const base = effectivePermissions(def.base_role as RoleCode, c.country);
        p.extraGrant = mine.filter((x) => !base.includes(x) && !NON_GRANTABLE.includes(x)); p.extraRevoke = base.filter((x) => !mine.includes(x));
        if (!p.roles.includes(def.base_role as RoleCode)) p.roles = [...p.roles, def.base_role as RoleCode];
      }
    }
    const e = this.userOv.get(p.id); if (!e || e.tenant !== tenant) return;
    const g = e.grant.filter((x) => !NON_GRANTABLE.includes(x));
    p.extraGrant = [...new Set([...(p.extraGrant ?? []).filter((x) => !e.revoke.includes(x)), ...g])];
    p.extraRevoke = [...new Set([...(p.extraRevoke ?? []).filter((x) => !g.includes(x)), ...e.revoke])];
  }
  customRoleOf(id: string, tenant: string | undefined) { const c = this.userCustom.get(id); return c && c.tenant === tenant ? c.role : null; }
  flagsOf(id: string, tenant: string | undefined) { const f = this.flags.get(id); return f && f.tenant === tenant ? f : null; }
  userRights(id: string, tenant: string) { const e = this.userOv.get(id); return e && e.tenant === tenant ? { grant: [...e.grant], revoke: [...e.revoke] } : { grant: [], revoke: [] }; }

  async setUserRights(tenant: string, actor: string, userId: string, grant: string[], revoke: string[]) {
    const known = new Set(allPermissions());
    for (const x of [...grant, ...revoke]) if (!known.has(x) || NON_GRANTABLE.includes(x)) throw new BadRequestException(`unknown or reserved permission: ${x}`);
    const g = [...new Set(grant)].filter((x) => !revoke.includes(x)); const r = [...new Set(revoke)];
    const pool = sharedPool();
    if (!pool) { if (g.length || r.length) this.userOv.set(userId, { tenant, grant: g, revoke: r }); else this.userOv.delete(userId); }
    else {
      const c = await pool.connect();
      try {
        await c.query('BEGIN'); await c.query('DELETE FROM user_permission_overrides WHERE user_id = $1', [userId]);
        for (const x of g) await c.query('INSERT INTO user_permission_overrides(user_id, tenant_slug, permission, granted, updated_by) VALUES ($1,$2,$3,TRUE,$4)', [userId, tenant, x, actor]);
        for (const x of r) await c.query('INSERT INTO user_permission_overrides(user_id, tenant_slug, permission, granted, updated_by) VALUES ($1,$2,$3,FALSE,$4)', [userId, tenant, x, actor]);
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK').catch(() => undefined); throw e; } finally { c.release(); }
      await this.refresh(true);
    }
    await this.audit.log({ actorId: actor, tenant, action: 'user.rights.update', entity: 'user', entityId: userId, details: { granted: g.length, withdrawn: r.length } });
    return { grant: g, revoke: r };
  }

  async setFlags(tenant: string, actor: string, userId: string, patch: { must_change_password?: boolean; locked?: boolean; locked_reason?: string | null }) {
    const cur = this.flags.get(userId); const next = { tenant, must_change_password: patch.must_change_password ?? cur?.must_change_password ?? false, locked: patch.locked ?? cur?.locked ?? false,
      locked_reason: patch.locked === false ? null : (patch.locked_reason ?? cur?.locked_reason ?? null), flagged_at: new Date().toISOString() };
    const pool = sharedPool();
    if (pool) {
      await pool.query(`INSERT INTO user_flags(user_id, tenant_slug, must_change_password, locked, locked_reason, flagged_at, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,NOW(),$6,NOW())
        ON CONFLICT (user_id) DO UPDATE SET must_change_password = EXCLUDED.must_change_password, locked = EXCLUDED.locked, locked_reason = EXCLUDED.locked_reason, flagged_at = CASE WHEN EXCLUDED.must_change_password AND NOT user_flags.must_change_password THEN NOW() ELSE user_flags.flagged_at END, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [userId, tenant, next.must_change_password, next.locked, next.locked_reason, actor]);
      await this.refresh(true);
    } else if (next.must_change_password || next.locked) this.flags.set(userId, next); else this.flags.delete(userId);
    return this.flagsOf(userId, tenant) ?? { must_change_password: false, locked: false, locked_reason: null };
  }

  /** Roles and permissions as seen for one country ('' = platform-wide defaults, edited by the root). */
  async matrix(country = '') {
    await this.refresh(true);
    const cc = country.toUpperCase();
    const roles = Object.keys(ROLE_META).filter((c) => !ROLE_META[c].hidden).map((code) => {
      const eff = effectivePermissions(code as RoleCode, cc || undefined); const glob = effectivePermissions(code as RoleCode); const def = ROLE_PERMISSIONS[code as RoleCode] ?? [];
      const ref = cc ? glob : def;
      return { code, label_fr: ROLE_META[code].fr, label_en: ROLE_META[code].en, scope: ROLE_META[code].scope, editable: ROLE_META[code].editable && !(cc && code === 'country_super_admin'),
        permissions: eff, changed: eff.length !== ref.length || eff.some((x) => !ref.includes(x)), custom: false };
    });
    const custom = cc ? this.customRoles.filter((r) => r.country_code === cc).map((r) => ({ code: r.code, label_fr: r.label_fr, label_en: r.label_en, base_role: r.base_role, scope: 'tenant', editable: true, custom: true,
      permissions: this.customPerms.get(`${cc}:${r.code}`) ?? [], changed: false })) : [];
    return { country: cc, roles: [...roles, ...custom], permissions: allPermissions().map((code) => ({ code, group: code.split(':')[0], label_fr: permissionLabel(code, 'fr'), label_en: permissionLabel(code, 'en'), group_fr: permissionGroupLabel(code.split(':')[0], 'fr'), group_en: permissionGroupLabel(code.split(':')[0], 'en'), grantable: !NON_GRANTABLE.includes(code) })) };
  }

  private editable(code: string, country: string) {
    const m = ROLE_META[code]; if (!m) throw new NotFoundException('unknown role');
    if (!m.editable || (country && code === 'country_super_admin')) throw new BadRequestException('this role cannot be modified');
  }
  private checkList(actor: Principal, permissions: unknown, allowed?: string[]): string[] {
    if (!Array.isArray(permissions) || permissions.some((x) => typeof x !== 'string')) throw new BadRequestException('permissions must be a list of permission codes');
    const known = new Set(allPermissions()); const want = [...new Set(permissions as string[])];
    const bad = want.filter((x) => !known.has(x)); if (bad.length) throw new BadRequestException(`unknown permission: ${bad.slice(0, 3).join(', ')}`);
    for (const x of want) {
      if (allowed?.includes(x)) continue;
      if (NON_GRANTABLE.includes(x)) throw new BadRequestException(`this right cannot be given to a role: ${x}`);
      if (!actor.isRoot && !principalHas(actor, x)) throw new ForbiddenException(`you cannot give a right you do not hold: ${x}`);
    }
    return want;
  }
  async setRole(actor: Principal, code: string, permissions: unknown, country = '') {
    const cc = country.toUpperCase(); this.editable(code, cc);
    const ref = cc ? effectivePermissions(code as RoleCode) : (ROLE_PERMISSIONS[code as RoleCode] ?? []);
    const want = this.checkList(actor, permissions, ref);
    const rows = [...want.filter((x) => !ref.includes(x)).map((x) => ({ country_code: cc, role_code: code, permission: x, granted: true })), ...ref.filter((x) => !want.includes(x)).map((x) => ({ country_code: cc, role_code: code, permission: x, granted: false }))];
    await this.store(code, cc, rows, actor.id);
    await this.audit.log({ actorId: actor.id, action: 'role.permissions.update', entity: 'role', entityId: code, details: { country: cc || null, granted: rows.filter((r) => r.granted).length, revoked: rows.filter((r) => !r.granted).length } });
    await this.refresh(true);
    return (await this.matrix(cc)).roles.find((r) => r.code === code);
  }
  async reset(actor: string, code: string, country = '') {
    const cc = country.toUpperCase(); this.editable(code, cc);
    await this.store(code, cc, [], actor);
    await this.audit.log({ actorId: actor, action: 'role.permissions.reset', entity: 'role', entityId: code, details: { country: cc || null } });
    await this.refresh(true);
    return (await this.matrix(cc)).roles.find((r) => r.code === code);
  }
  private async store(code: string, country: string, rows: { country_code: string; role_code: string; permission: string; granted: boolean }[], actor: string) {
    const p = sharedPool();
    if (!p) { this.mem = [...this.mem.filter((r) => !(r.role_code === code && r.country_code === country)), ...rows]; return; }
    const c = await p.connect();
    try {
      await c.query('BEGIN');
      await c.query('DELETE FROM role_permission_overrides WHERE role_code = $1 AND country_code = $2', [code, country]);
      for (const r of rows) await c.query('INSERT INTO role_permission_overrides(country_code, role_code, permission, granted, updated_by) VALUES ($1,$2,$3,$4,$5)', [r.country_code, r.role_code, r.permission, r.granted, actor]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => undefined); throw e; } finally { c.release(); }
  }

  // ---- custom roles of a country --------------------------------------------------------------------------------------------------------------
  private needCountry(country: string) { const cc = country.toUpperCase(); if (!/^[A-Z]{2}$/.test(cc)) throw new BadRequestException('a country is required for custom roles'); return cc; }
  private async saveCustomPerms(country: string, code: string, perms: string[], actor: string) {
    const rows = perms.map((x) => ({ country_code: country, role_code: code, permission: x, granted: true }));
    await this.store(code, country, rows, actor);
  }
  async createCustom(actor: Principal, country: string, b: any) {
    const cc = this.needCountry(country);
    const fr = typeof b?.label_fr === 'string' ? b.label_fr.trim() : ''; const en = typeof b?.label_en === 'string' && b.label_en.trim() ? b.label_en.trim() : fr;
    if (fr.length < 2 || fr.length > 80 || en.length < 2 || en.length > 80) throw new BadRequestException('label_fr (2 to 80 characters) is required');
    if (!CUSTOM_BASES.includes(b?.base_role)) throw new BadRequestException(`base_role must be one of ${CUSTOM_BASES.join(', ')}`);
    await this.refresh(true);
    if (this.customRoles.filter((r) => r.country_code === cc).length >= 30) throw new BadRequestException('at most 30 custom roles per country');
    const slug = en.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'role';
    let code = `c_${slug}`; let n = 2; while (this.customRoles.some((r) => r.country_code === cc && r.code === code)) code = `c_${slug.slice(0, 22)}_${n++}`;
    const perms = effectivePermissions(b.base_role as RoleCode, cc).filter((x) => !NON_GRANTABLE.includes(x) && (actor.isRoot || principalHas(actor, x)));
    const row = { country_code: cc, code, label_fr: fr, label_en: en, base_role: b.base_role as string };
    const p = sharedPool();
    if (p) await p.query('INSERT INTO custom_roles(country_code, code, label_fr, label_en, base_role, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [cc, code, fr, en, row.base_role, actor.id]);
    else this.customRoles.push(row);
    await this.saveCustomPerms(cc, code, perms, actor.id);
    await this.audit.log({ actorId: actor.id, action: 'role.custom.create', entity: 'role', entityId: code, details: { country: cc, base_role: row.base_role } });
    await this.refresh(true);
    return (await this.matrix(cc)).roles.find((r) => r.code === code);
  }
  private async customOf(country: string, code: string) {
    await this.refresh(true);
    const d = this.customRoles.find((r) => r.country_code === country && r.code === code); if (!d) throw new NotFoundException('unknown custom role in this country'); return d;
  }
  async setCustom(actor: Principal, country: string, code: string, permissions: unknown) {
    const cc = this.needCountry(country); await this.customOf(cc, code);
    const want = this.checkList(actor, permissions);
    await this.saveCustomPerms(cc, code, want, actor.id);
    await this.audit.log({ actorId: actor.id, action: 'role.custom.update', entity: 'role', entityId: code, details: { country: cc, count: want.length } });
    await this.refresh(true);
    return (await this.matrix(cc)).roles.find((r) => r.code === code);
  }
  async deleteCustom(actor: string, country: string, code: string) {
    const cc = this.needCountry(country); await this.customOf(cc, code);
    const p = sharedPool();
    if (p) {
      await p.query('DELETE FROM user_custom_roles WHERE country_code = $1 AND role_code = $2', [cc, code]);
      await p.query('DELETE FROM role_permission_overrides WHERE country_code = $1 AND role_code = $2', [cc, code]);
      await p.query('DELETE FROM custom_roles WHERE country_code = $1 AND code = $2', [cc, code]);
    } else { this.customRoles = this.customRoles.filter((r) => !(r.country_code === cc && r.code === code)); this.mem = this.mem.filter((r) => !(r.country_code === cc && r.role_code === code)); for (const [k, v] of this.userCustom) if (v.country === cc && v.role === code) this.userCustom.delete(k); }
    await this.audit.log({ actorId: actor, action: 'role.custom.delete', entity: 'role', entityId: code, details: { country: cc } });
    await this.refresh(true);
    return { deleted: code };
  }
  /** Gives a person of a school of this country the custom role (null removes it). The person keeps the scope rules of the role's base role. */
  async assignCustom(actor: string, country: string, tenant: string, userId: string, code: string | null) {
    const cc = this.needCountry(country);
    if ((await this.tenantCountry(tenant)) !== cc) throw new ForbiddenException('this school is outside the country');
    if (code) await this.customOf(cc, code);
    const p = sharedPool();
    if (p) {
      if (code) await p.query('INSERT INTO user_custom_roles(user_id, tenant_slug, country_code, role_code, assigned_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id, tenant_slug) DO UPDATE SET role_code = $4, country_code = $3, assigned_by = $5, assigned_at = NOW()', [userId, tenant, cc, code, actor]);
      else await p.query('DELETE FROM user_custom_roles WHERE user_id = $1 AND tenant_slug = $2', [userId, tenant]);
    } else if (code) this.userCustom.set(userId, { tenant, country: cc, role: code }); else this.userCustom.delete(userId);
    await this.audit.log({ actorId: actor, tenant, action: code ? 'role.custom.assign' : 'role.custom.unassign', entity: 'user', entityId: userId, details: { role: code } });
    await this.refresh(true);
    return { user_id: userId, custom_role: code };
  }
}
