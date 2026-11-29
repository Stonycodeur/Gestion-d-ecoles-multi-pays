import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SignJWT } from 'jose';
import { join } from 'node:path';
import { Pool } from 'pg';

process.env.RATE_LIMIT_PER_MIN = '5000'; process.env.RATE_LIMIT_AUTH_PER_MIN = '1000';
const SECRET = 'y'.repeat(40);
process.env.AUTH_MODE = 'sandbox';
process.env.SANDBOX_JWT_SECRET = SECRET;
process.env.MODULES_DIR = join(__dirname, '../../../../packages/modules');

const enabled = !!process.env.DATABASE_URL && !!process.env.DATABASE_ADMIN_URL;
(enabled ? describe : describe.skip)('Phase 20 e2e: roles and permissions per country, custom roles', () => {
  jest.setTimeout(90000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string; let perms: any;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const tok = async (role: string, tenant: string, n: number) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant })).body.access_token as string;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    perms = app.get((await import('../core/permissions.service')).PermissionsService);
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9500)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DELETE FROM user_custom_roles'); await admin.query('DELETE FROM custom_roles'); await admin.query('DELETE FROM role_permission_overrides');
    for (const [s, c, t] of [['e2e_r_ga', 'GA', 'lycee'], ['e2e_r_ci', 'CI', 'college']]) {
      await admin.query(`DROP SCHEMA IF EXISTS tenant_${s} CASCADE`); await admin.query('DELETE FROM tenants WHERE slug = $1', [s]);
      await call('post', '/tenants', rootT).send({ slug: s, name: `Ecole ${c}`, school_type: t, country_code: c }).expect(201);
    }
    await admin.query('DELETE FROM country_admins WHERE user_id = $1', [U(81)]); await admin.query("INSERT INTO country_admins(user_id, country_code) VALUES ($1,'GA')", [U(81)]);
    await perms.refresh(true);
  });
  afterAll(async () => { await admin.query('DELETE FROM country_admins WHERE user_id = $1', [U(81)]); await admin.query('DELETE FROM user_custom_roles'); await admin.query('DELETE FROM custom_roles'); await admin.query('DELETE FROM role_permission_overrides'); await app.close(); await admin.end(); });

  const rights = async (role: string, tenant: string, n: number): Promise<string[]> => (await call('get', '/me/navigation', await tok(role, tenant, n)).expect(200)).body.rights;

  it('a country super-admin changes the permissions of a role for his country only', async () => {
    const ca = await tok('country_super_admin', 'e2e_r_ga', 81);
    const m = (await call('get', '/roles/matrix', ca).expect(200)).body; expect(m.country).toBe('GA');
    const teacher = m.roles.find((r: any) => r.code === 'teacher'); expect(teacher.permissions).toContain('schedule:read');
    await call('put', '/roles/teacher/permissions', ca).send({ permissions: teacher.permissions.filter((x: string) => x !== 'schedule:read') }).expect(200);
    expect(await rights('teacher', 'e2e_r_ga', 82)).not.toContain('schedule:read');   // Gabon: withdrawn
    expect(await rights('teacher', 'e2e_r_ci', 83)).toContain('schedule:read');       // Côte d'Ivoire: untouched
    await call('get', '/roles/matrix?country=CI', ca).expect(403);                     // not his country
    await call('put', '/roles/teacher/permissions?country=CI', ca).send({ permissions: [] }).expect(403);
    await call('post', '/roles/teacher/reset', ca).expect(201);
    expect(await rights('teacher', 'e2e_r_ga', 82)).toContain('schedule:read');
  });
  it('rights that belong to the root can never be given, and a country super-admin cannot give what he does not hold', async () => {
    const ca = await tok('country_super_admin', 'e2e_r_ga', 81);
    const teacher = (await call('get', '/roles/matrix', ca).expect(200)).body.roles.find((r: any) => r.code === 'teacher');
    await call('put', '/roles/teacher/permissions', ca).send({ permissions: [...teacher.permissions, 'roles:manage'] }).expect(400);
    await call('put', '/roles/teacher/permissions', ca).send({ permissions: [...teacher.permissions, 'tenants:manage'] }).expect(400);
    await call('put', '/roles/country_super_admin/permissions', ca).send({ permissions: [] }).expect(400);   // his own role is not his to edit
    await call('put', '/roles/root_super_admin/permissions', ca).send({ permissions: [] }).expect(400);
    const adm = await tok('admin', 'e2e_r_ga', 84);
    await call('get', '/roles/matrix', adm).expect(403); await call('post', '/roles/custom', adm).send({ label_fr: 'X', base_role: 'teacher' }).expect(403);
  });
  it('the root edits the rules of any country or of all of them; the country layer sits on top', async () => {
    const t = (await call('get', '/roles/matrix?country=CI', rootT).expect(200)).body.roles.find((r: any) => r.code === 'accountant');
    await call('put', '/roles/accountant/permissions?country=CI', rootT).send({ permissions: t.permissions.filter((x: string) => x !== 'students:read') }).expect(200);
    expect(await rights('accountant', 'e2e_r_ci', 85)).not.toContain('students:read');
    expect(await rights('accountant', 'e2e_r_ga', 86)).toContain('students:read');
    const g = (await call('get', '/roles/matrix', rootT).expect(200)).body; expect(g.country).toBe('');
    await call('post', '/roles/accountant/reset?country=CI', rootT).expect(201);
  });
  it('custom roles: created for one country on top of a base role, edited, given to a person, removed', async () => {
    const ca = await tok('country_super_admin', 'e2e_r_ga', 81);
    const bad = await call('post', '/roles/custom', ca).send({ label_fr: 'Surveillant général', label_en: 'Chief monitor', base_role: 'root_super_admin' }).expect(400); expect(bad.status).toBe(400);
    const r = (await call('post', '/roles/custom', ca).send({ label_fr: 'Surveillant général', label_en: 'Chief monitor', base_role: 'education_assistant' }).expect(201)).body;
    expect(r.code).toMatch(/^c_chief_monitor/); expect(r.custom).toBe(true); expect(r.permissions).toContain('absences:read');
    const m = (await call('get', '/roles/matrix', ca).expect(200)).body; expect(m.roles.some((x: any) => x.code === r.code)).toBe(true);
    await call('put', `/roles/custom/${r.code}/permissions`, ca).send({ permissions: ['absences:read', 'grades:read'] }).expect(200);
    const after = (await call('get', '/roles/matrix', ca).expect(200)).body.roles.find((x: any) => x.code === r.code); expect(after.permissions.sort()).toEqual(['absences:read', 'grades:read']);
    await call('put', `/roles/custom/${r.code}/permissions`, ca).send({ permissions: ['roles:manage'] }).expect(400);
    const ci = (await call('get', '/roles/matrix?country=CI', rootT).expect(200)).body; expect(ci.roles.some((x: any) => x.code === r.code)).toBe(false);   // another country does not see it
    await call('delete', `/roles/custom/${r.code}`, ca).expect(200);
    expect((await call('get', '/roles/matrix', ca).expect(200)).body.roles.some((x: any) => x.code === r.code)).toBe(false);
  });
});
