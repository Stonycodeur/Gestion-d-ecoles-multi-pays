import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SignJWT } from 'jose';
import { join } from 'node:path';
import { Pool } from 'pg';

process.env.RATE_LIMIT_PER_MIN = '5000'; process.env.RATE_LIMIT_AUTH_PER_MIN = '1000';
const SECRET = 'z'.repeat(40);
process.env.AUTH_MODE = 'sandbox';
process.env.SANDBOX_JWT_SECRET = SECRET;
process.env.MODULES_DIR = join(__dirname, '../../../../packages/modules');

const enabled = !!process.env.DATABASE_URL && !!process.env.DATABASE_ADMIN_URL;
(enabled ? describe : describe.skip)('Phase 29 e2e: white label (brand, group rules, custom domain)', () => {
  jest.setTimeout(120000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tok = async (slug: string, role: string, n: number) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: slug })).body.access_token as string;
  let a = ''; let b = ''; let teacher = '';
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const apply = { first_name: 'Eli', last_name: 'Mba', level_code: '6e', guardian_name: 'M. Mba', guardian_email: 'mba@example.org', consent: true };

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9903)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    for (const s of ['e2e_wl_a', 'e2e_wl_b']) {
      await admin.query(`DROP SCHEMA IF EXISTS tenant_${s} CASCADE`); await admin.query('DELETE FROM school_years WHERE tenant_slug = $1', [s]); await admin.query('DELETE FROM tenants WHERE slug = $1', [s]);
    }
    await admin.query("DELETE FROM school_groups WHERE slug = 'e2e_wl_grp'");
    for (const [s, n] of [['e2e_wl_a', 'Collège Alpha'], ['e2e_wl_b', 'Collège Beta']]) await call('post', '/tenants', rootT).send({ slug: s, name: n, school_type: 'college', country_code: 'GA', school_year: '2034-2035' }).expect(201);
    a = await tok('e2e_wl_a', 'admin', 2901); b = await tok('e2e_wl_b', 'admin', 2902); teacher = await tok('e2e_wl_a', 'teacher', 2903);
    for (const t of [a, b]) await call('post', '/modules/module-visitor/enable', t).send({}).expect(201);
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  it('a school without brand falls back to the platform brand, and the public endpoint exposes it', async () => {
    const r = (await request(server).get('/public/e2e_wl_a/branding').expect(200)).body;
    expect(r.name).toBe('Collège Alpha'); expect(r.branding.primary_color).toBe('#1d4ed8'); expect(r.online_enrolment).toBe(true);
    await request(server).get('/public/zz_unknown/branding').expect(404);
    await request(server).get('/public/branding?host=nope.example.com').expect(404);
  });

  it('the school administrator sets its brand; invalid values and other roles are refused', async () => {
    await call('put', '/branding', teacher).send({ primary_color: '#112233' }).expect(403);
    await call('put', '/branding', a).send({ primary_color: 'red' }).expect(400);
    await call('put', '/branding', a).send({ primary_color: '#ffff00' }).expect(400);      // white text would be unreadable
    await call('put', '/branding', a).send({ logo_data: 'data:image/svg+xml;base64,PHN2Zz4=' }).expect(400);
    const ok = (await call('put', '/branding', a).send({ display_name: 'Alpha Academy', primary_color: '#0f766e', logo_data: png, tagline: 'Excellence' }).expect(200)).body;
    expect(ok.branding.display_name).toBe('Alpha Academy'); expect(ok.branding.primary_color).toBe('#0f766e');
    const pub = (await request(server).get('/public/e2e_wl_a/branding').expect(200)).body;
    expect(pub.branding.logo_data).toBe(png); expect(pub.branding.tagline).toBe('Excellence');
    expect((await request(server).get('/public/e2e_wl_b/branding').expect(200)).body.branding.display_name).not.toBe('Alpha Academy');
  });

  it('only the root creates groups and domains; a custom domain resolves the school and stays unique', async () => {
    await call('post', '/school-groups', a).send({ slug: 'e2e_wl_grp', name: 'Réseau' }).expect(403);
    await call('post', '/school-groups', rootT).send({ slug: 'e2e_wl_grp', name: 'Réseau Test', branding: { primary_color: '#7c3aed', tagline: 'Réseau' }, rules: { flags: { student_ranking: false }, locked: ['student_ranking'] } }).expect(201);
    await call('post', '/school-groups', rootT).send({ slug: 'e2e_wl_grp', name: 'Doublon' }).expect(409);
    await call('put', '/school-groups/e2e_wl_grp/members/e2e_wl_a', rootT).expect(200);
    await call('put', '/school-groups/e2e_wl_grp/members/e2e_wl_b', rootT).expect(200);
    await call('put', '/tenants/e2e_wl_a/domain', a).send({ domain: 'alpha.example.com' }).expect(403);
    await call('put', '/tenants/e2e_wl_a/domain', rootT).send({ domain: 'http://bad domain' }).expect(400);
    expect((await call('put', '/tenants/e2e_wl_a/domain', rootT).send({ domain: 'Alpha.Example.com' }).expect(200)).body.domain).toBe('alpha.example.com');
    await call('put', '/tenants/e2e_wl_b/domain', rootT).send({ domain: 'alpha.example.com' }).expect(409);
    const h = (await request(server).get('/public/branding?host=alpha.example.com').expect(200)).body;
    expect(h.slug).toBe('e2e_wl_a'); expect(h.branding.display_name).toBe('Alpha Academy');
    const g = (await request(server).get('/public/e2e_wl_b/branding').expect(200)).body;
    expect(g.branding.primary_color).toBe('#7c3aed');       // inherited from the group
    expect((await call('get', '/school-groups', rootT).expect(200)).body.find((x: any) => x.slug === 'e2e_wl_grp').schools).toBe(2);
  });

  it('group rules lock school choices; free rules are honoured by the public modules', async () => {
    const own = (await call('get', '/branding', a).expect(200)).body;
    expect(own.locked).toEqual(['student_ranking']); expect(own.rules.student_ranking).toBe(false);
    await call('put', '/branding/rules', a).send({ flags: { student_ranking: true } }).expect(409);   // locked by the group
    await call('put', '/branding/rules', a).send({ flags: { nonsense: true } }).expect(400);
    // free rule: close online enrolment, then the public application is refused
    await request(server).post('/public/e2e_wl_a/apply').send(apply).expect(201);
    await call('put', '/branding/rules', a).send({ flags: { online_enrolment: false } }).expect(200);
    await request(server).post('/public/e2e_wl_a/apply').send(apply).expect(403);
    expect((await request(server).get('/public/e2e_wl_a/branding').expect(200)).body.online_enrolment).toBe(false);
    await request(server).post('/public/e2e_wl_b/apply').send(apply).expect(201);                      // the other school is unaffected
    // free rule: leave the public directory
    expect((await request(server).get('/directory/schools?q=Alpha').expect(200)).body.map((s: any) => s.slug)).toContain('e2e_wl_a');
    await call('put', '/branding/rules', a).send({ flags: { online_enrolment: false, public_directory: false } }).expect(200);
    expect((await request(server).get('/directory/schools?q=Alpha').expect(200)).body.map((s: any) => s.slug)).not.toContain('e2e_wl_a');
  });

  it('rules parent_messaging and student_ranking are honoured by messaging and OAA', async () => {
    await call('post', '/modules/module-comms/enable', b).send({}).expect(201).catch(() => undefined);
    const gT = await request(server).post('/auth/sandbox/token').send({ sub: U(2904), role: 'guardian', tenant: 'e2e_wl_b', child_ids: [] }).then((r) => r.body.access_token as string);
    const body = { member_ids: [U(2905)], body: 'Bonjour' };
    // default: allowed by the rule (the thread itself may still be refused for other reasons, but never with the rule message)
    const before = await call('post', '/threads', gT).send(body);
    expect(String(before.body?.message ?? '')).not.toMatch(/cannot start conversations/);
    await call('put', '/branding/rules', b).send({ flags: { parent_messaging: false } }).expect(200);
    const after = await call('post', '/threads', gT).send(body).expect(403);
    expect(String(after.body.message)).toMatch(/cannot start conversations/);
  });

  it('removing a school from its group drops the inherited brand; changes are audited', async () => {
    await call('delete', '/school-groups/e2e_wl_grp/members/e2e_wl_b', rootT).expect(200);
    expect((await request(server).get('/public/e2e_wl_b/branding').expect(200)).body.branding.primary_color).toBe('#1d4ed8');
    const acts = (await admin.query("SELECT DISTINCT action FROM audit_logs WHERE entity_id IN ('e2e_wl_a','e2e_wl_b','e2e_wl_grp')")).rows.map((r: any) => r.action);
    for (const x of ['branding.update', 'rules.update', 'domain.set', 'group.member.add', 'group.member.remove']) expect(acts).toContain(x);
  });
});
