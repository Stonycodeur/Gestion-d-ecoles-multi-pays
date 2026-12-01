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
process.env.PUBLIC_WEB_URL = 'https://app.example.org';

const enabled = !!process.env.DATABASE_URL && !!process.env.DATABASE_ADMIN_URL;
(enabled ? describe : describe.skip)('Phase 27 e2e: diplomas and certificates with a verifiable QR code', () => {
  jest.setTimeout(120000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tokx = async (role: string, n: number, extra: Record<string, unknown> = {}) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_dip27', ...extra })).body.access_token as string;
  let adm = ''; let ada = ''; let bao = ''; let adaT = ''; let baoT = ''; let guardT = ''; let docId = ''; let token = '';

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9902)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_dip27 CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_dip27'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_dip27'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_dip27', name: 'Lycée Diplôme', school_type: 'lycee', country_code: 'GA', school_year: '2033-2034' }).expect(201);
    adm = await tokx('admin', 2701);
    const cls = (await call('post', '/classes', adm).send({ name: 'Tle A', level_code: 'Tle', section: 'A', school_year: '2033-2034' }).expect(201)).body.id;
    const mk = async (fn: string) => (await call('post', '/students', adm).send({ first_name: fn, last_name: 'Obiang', class_id: cls }).expect(201)).body.student.id as string;
    ada = await mk('Ada'); bao = await mk('Bao');
    adaT = await tokx('student', 2702, { student_id: ada }); baoT = await tokx('student', 2703, { student_id: bao });
    guardT = await tokx('guardian', 2704, { child_ids: [ada] });
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  it('staff issue documents with a serial number; invalid input and other roles are refused', async () => {
    const d = (await call('post', '/diplomas', adm).send({ student_id: ada, kind: 'diploma', title: 'Baccalauréat série A', mention: 'Bien', school_year: '2033-2034', issued_on: '2034-06-30' }).expect(201)).body;
    expect(d.serial).toBe('DIP-2034-000001'); expect(d.status).toBe('active'); docId = d.id;
    const c = (await call('post', '/diplomas', adm).send({ student_id: bao, kind: 'attestation', title: 'Attestation de scolarité', issued_on: '2034-01-10' }).expect(201)).body;
    expect(c.serial).toBe('ATT-2034-000002');
    await call('post', '/diplomas', adm).send({ student_id: ada, kind: 'medal', title: 'Médaille' }).expect(400);
    await call('post', '/diplomas', adm).send({ student_id: ada, kind: 'diploma', title: 'x' }).expect(400);
    await call('post', '/diplomas', adm).send({ student_id: ada, kind: 'diploma', title: 'Titre valide', issued_on: '30/06/2034' }).expect(400);
    await call('post', '/diplomas', adaT).send({ student_id: ada, kind: 'diploma', title: 'Faux diplôme' }).expect(403);
    await call('post', '/diplomas', await tokx('teacher', 2705)).send({ student_id: ada, kind: 'diploma', title: 'Faux diplôme' }).expect(403);
  });

  it('a student and a guardian only see their own documents; staff see all', async () => {
    expect((await call('get', '/diplomas', adm).expect(200)).body).toHaveLength(2);
    const mine = (await call('get', '/diplomas', adaT).expect(200)).body; expect(mine).toHaveLength(1); expect(mine[0].serial).toBe('DIP-2034-000001');
    expect(mine[0].verify_url).toMatch(/^https:\/\/app\.example\.org\/verify\/e2e_dip27\/[A-Za-z0-9_-]{16,64}$/); expect(JSON.stringify(mine)).not.toContain('verify_token');
    token = mine[0].verify_url.split('/').pop();
    expect((await call('get', '/diplomas', guardT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/diplomas', baoT).expect(200)).body.map((x: any) => x.serial)).toEqual(['ATT-2034-000002']);
    await call('get', `/diplomas?student_id=${ada}`, baoT).expect(403);
  });

  it('PDF with QR code for the owner and staff, not for someone else', async () => {
    const r = await call('get', `/diplomas/${docId}/pdf?locale=en`, adaT).buffer(true).parse((res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(String(r.headers['content-type'])).toContain('application/pdf'); expect((r.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    await call('get', `/diplomas/${docId}/pdf`, adm).expect(200);
    await call('get', `/diplomas/${docId}/pdf`, baoT).expect(403);
  });

  it('public verification: no sign-in, reduced name, unknown or malformed token = 404', async () => {
    const v = (await request(server).get(`/public/e2e_dip27/diplomas/verify/${token}`).expect(200)).body;
    expect(v.valid).toBe(true); expect(v.status).toBe('active'); expect(v.serial).toBe('DIP-2034-000001'); expect(v.school).toBe('Lycée Diplôme');
    expect(v.holder).toBe('A. OBIANG'); expect(JSON.stringify(v)).not.toContain('Ada');
    await request(server).get('/public/e2e_dip27/diplomas/verify/AAAAAAAAAAAAAAAAAAAAAAAA').expect(404);
    await request(server).get('/public/e2e_dip27/diplomas/verify/short').expect(404);
    await request(server).get(`/public/no_such_school/diplomas/verify/${token}`).expect(404);
  });

  it('cancelling needs a reason, shows on the verification page, is audited and cannot be repeated', async () => {
    await call('post', `/diplomas/${docId}/revoke`, adm).send({}).expect(400);
    await call('post', `/diplomas/${docId}/revoke`, adaT).send({ reason: 'je ne veux plus' }).expect(403);
    await call('post', `/diplomas/${docId}/revoke`, adm).send({ reason: 'Erreur de saisie' }).expect(201);
    const v = (await request(server).get(`/public/e2e_dip27/diplomas/verify/${token}`).expect(200)).body;
    expect(v.valid).toBe(false); expect(v.status).toBe('revoked');
    await call('post', `/diplomas/${docId}/revoke`, adm).send({ reason: 'Encore' }).expect(404);
    await call('get', `/diplomas/${docId}/pdf`, adaT).expect(200);   // the cancelled document stays downloadable, stamped as cancelled
    const log = await admin.query("SELECT action FROM audit_logs WHERE entity = 'diploma' AND entity_id = $1 ORDER BY id", [docId]);
    expect(log.rows.map((x: any) => x.action)).toEqual(expect.arrayContaining(['diploma.issue', 'diploma.revoke']));
  });
});
