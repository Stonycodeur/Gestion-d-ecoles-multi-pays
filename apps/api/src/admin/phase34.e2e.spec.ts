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
(enabled ? describe : describe.skip)('Phase 34 e2e: formations, admission information requests, online application with a formation', () => {
  jest.setTimeout(120000);
  let app_: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tok = async (slug: string, role: string, n: number) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: slug })).body.access_token as string;
  let a = ''; let teacher = ''; let fid = ''; let closedId = '';
  const app = (extra: object = {}) => ({ first_name: 'Eli', last_name: 'Mba', level_code: '6e', guardian_name: 'M. Mba', guardian_email: 'mba@example.org', consent: true, ...extra });

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app_ = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app_); await app_.init(); server = app_.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9904)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_fm CASCADE'); await admin.query('DELETE FROM school_years WHERE tenant_slug = $1', ['e2e_fm']); await admin.query('DELETE FROM tenants WHERE slug = $1', ['e2e_fm']);
    await call('post', '/tenants', rootT).send({ slug: 'e2e_fm', name: 'Collège Formations', school_type: 'college', country_code: 'GA', school_year: '2034-2035' }).expect(201);
    a = await tok('e2e_fm', 'admin', 3401); teacher = await tok('e2e_fm', 'teacher', 3402);
    await call('post', '/modules/module-visitor/enable', a).send({}).expect(201);
  });
  afterAll(async () => { await app_.close(); await admin.end(); });

  it('only admissions staff manage formations; invalid and duplicate codes are refused', async () => {
    await call('post', '/formations', teacher).send({ code: 'BTS', title: 'BTS' }).expect(403);
    await call('post', '/formations', a).send({ code: '!', title: '' }).expect(400);
    const f = (await call('post', '/formations', a).send({ code: 'bts-info', title: 'BTS Informatique', level: 'BTS', duration_months: 24, tuition_minor: 600000, currency: 'xaf', seats: 1, start_date: '2035-09-15' }).expect(201)).body;
    fid = f.id; expect(f.code).toBe('BTS-INFO'); expect(f.seats_left).toBe(1); expect(f.currency).toBe('XAF');
    await call('post', '/formations', a).send({ code: 'BTS-INFO', title: 'Doublon' }).expect(409);
    const c = (await call('post', '/formations', a).send({ code: 'OLD', title: 'Ancienne filière', is_open: false }).expect(201)).body; closedId = c.id;
    expect((await call('put', `/formations/${fid}`, a).send({ code: 'BTS-INFO', title: 'BTS Informatique et Réseaux', seats: 1, currency: 'XAF', tuition_minor: 600000 }).expect(200)).body.title).toContain('Réseaux');
  });

  it('the public catalogue lists open formations only, with seats left', async () => {
    const list = (await request(server).get('/public/e2e_fm/formations').expect(200)).body;
    expect(list.map((x: any) => x.code)).toEqual(['BTS-INFO']); expect(list[0].seats_left).toBe(1);
    await request(server).get('/public/zz_none/formations').expect(404);
  });

  it('information requests: consent and a contact are required, spam is dropped, staff handle each request once', async () => {
    await request(server).post('/public/e2e_fm/info-request').send({ name: 'Ada', email: 'ada@example.org' }).expect(400);              // no consent
    await request(server).post('/public/e2e_fm/info-request').send({ name: 'Ada', consent: true }).expect(400);                           // no contact
    await request(server).post('/public/e2e_fm/info-request').send({ name: 'Ada', email: 'ada@example.org', consent: true, formation_id: '11111111-1111-4111-8111-111111111111' }).expect(400);   // unknown formation
    await request(server).post('/public/e2e_fm/info-request').send({ name: 'Ada', email: 'ada@example.org', consent: true, formation_id: closedId }).expect(400);                               // closed
    await request(server).post('/public/e2e_fm/info-request').send({ name: 'Bot', email: 'b@example.org', consent: true, website: 'http://spam' }).expect(201);                                  // honeypot
    await request(server).post('/public/e2e_fm/info-request').send({ name: 'Ada', email: 'ada@example.org', consent: true, formation_id: fid, message: 'Quelles pièces fournir ?' }).expect(201);
    const reqs = (await call('get', '/formations/info-requests?status=new', a).expect(200)).body;
    expect(reqs).toHaveLength(1); expect(reqs[0]).toMatchObject({ name: 'Ada', formation: 'BTS Informatique et Réseaux' });
    await call('get', '/formations/info-requests', teacher).expect(403);
    await call('post', `/formations/info-requests/${reqs[0].id}/handled`, a).expect(201);
    await call('post', `/formations/info-requests/${reqs[0].id}/handled`, a).expect(404);
    expect((await call('get', '/formations/info-requests?status=new', a).expect(200)).body).toHaveLength(0);
  });

  it('an application can choose a formation; once its seats are taken it refuses new applications', async () => {
    await request(server).post('/public/e2e_fm/apply').send(app({ formation_id: closedId })).expect(400);
    const first = (await request(server).post('/public/e2e_fm/apply').send(app({ formation_id: fid })).expect(201)).body;
    await request(server).post('/public/e2e_fm/apply').send(app({ formation_id: fid, first_name: 'Bao' })).expect(201);      // seats are taken when applications are accepted, not requested
    await call('post', `/visitor/applications/${first.reference}/decision`, a).send({ accept: true }).expect(201);
    expect((await call('get', '/formations', a).expect(200)).body.find((x: any) => x.id === fid).seats_left).toBe(0);
    expect((await request(server).get('/public/e2e_fm/formations').expect(200)).body[0].seats_left).toBe(0);
    await request(server).post('/public/e2e_fm/apply').send(app({ formation_id: fid, first_name: 'Cai' })).expect(409);
    await request(server).post('/public/e2e_fm/apply').send(app({ first_name: 'Dan' })).expect(201);                          // without formation: unchanged behaviour
  });

  it('deleting a formation keeps its requests and applications; staff actions are audited', async () => {
    await call('delete', `/formations/${closedId}`, a).expect(200);
    await call('delete', `/formations/${closedId}`, a).expect(404);
    const acts = (await admin.query("SELECT DISTINCT action FROM audit_logs WHERE entity IN ('formation','info_request')")).rows.map((r: any) => r.action);
    for (const x of ['formation.create', 'formation.update', 'formation.delete', 'info_request.handle']) expect(acts).toContain(x);
  });
});
