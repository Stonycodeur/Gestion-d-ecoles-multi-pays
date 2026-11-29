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
(enabled ? describe : describe.skip)('Phase 22 e2e: year rollover of students', () => {
  jest.setTimeout(90000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string; let perms: any;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const tok = async (role: string, tenant: string, n: number) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant })).body.access_token as string;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);

  let adm = '';
  const tokx = async (role: string, n: number) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_roll' })).body.access_token as string;
  const klass = async (year: string) => { const r = (await call('get', '/classes', adm).expect(200)).body; return (Array.isArray(r) ? r : r.data).filter((c: any) => c.school_year === year); };
  const studentsOf = async () => { const r = (await call('get', '/students', adm).expect(200)).body; return Array.isArray(r) ? r : r.data; };

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9700)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_roll CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_roll'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_roll'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_roll', name: 'Collège Passage', school_type: 'college', country_code: 'GA', school_year: '2031-2032' }).expect(201);
    adm = await tokx('admin', 91);
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  it('moves students up, keeps repeaters, graduates the last level, and is safe to run twice', async () => {
    const a = (await call('post', '/classes', adm).send({ name: '6e A', level_code: '6e', section: 'A', school_year: '2031-2032' }).expect(201)).body.id;
    const z = (await call('post', '/classes', adm).send({ name: '3e A', level_code: '3e', section: 'A', school_year: '2031-2032' }).expect(201)).body.id;
    const mk = async (fn: string, cls: string) => (await call('post', '/students', adm).send({ first_name: fn, last_name: 'Test', class_id: cls }).expect(201)).body.student.id as string;
    const up = await mk('Ada', a); const rep = await mk('Bao', a); const grad = await mk('Cleo', z);
    await call('post', '/modules/module-school-life/enable', adm).expect(201);
    const c = (await call('post', '/life/councils', adm).send({ class_id: a, period_code: 'T3', school_year: '2031-2032' }).expect(201)).body;
    await call('post', '/life/decisions', adm).send({ council_id: c.id, student_id: rep, decision: 'repeat' }).expect(201);
    await call('post', '/life/decisions', adm).send({ council_id: c.id, student_id: up, decision: 'passage' }).expect(201);

    await call('post', '/school/years/2032-2033/promote', adm).send({}).expect(404);                     // the new year must be opened first
    await call('post', '/school/years', adm).send({ label: '2032-2033' }).expect(201);
    const tea = await tokx('teacher', 92); await call('post', '/school/years/2032-2033/promote', tea).send({}).expect(403);
    await call('post', '/school/years/2032-2033/promote', adm).send({}).expect(201).then((r: any) => expect(r.body).toMatchObject({ from: '2031-2032', promoted: 2, repeated: 0, graduated: 1 }));   // council not validated yet: both go up
    await call('patch', `/life/councils/${c.id}`, adm).send({ status: 'validated' }).expect(200);
    // students already moved: nothing left in the old classes, a second run changes nothing
    await call('post', '/school/years/2032-2033/promote', adm).send({}).expect(201).then((r: any) => expect(r.body).toMatchObject({ promoted: 0, repeated: 0, graduated: 0 }));

    const newClasses = await klass('2032-2033'); const names = newClasses.map((x: any) => x.name).sort();
    expect(names).toContain('5e A');
    const st = await studentsOf(); const by = (id: string) => st.find((s: any) => s.id === id);
    expect(newClasses.find((x: any) => x.id === by(up).class_id).name).toBe('5e A');
    expect(by(grad).status).toBe('graduated');
    expect(by(rep).class_id).toBe(by(up).class_id);                                                         // not validated at the time: promoted too
  });

  it('a validated council keeps a repeating student at his level', async () => {
    const a = (await klass('2032-2033')).find((x: any) => x.name === '5e A').id as string;
    const mk = async (fn: string) => (await call('post', '/students', adm).send({ first_name: fn, last_name: 'Test', class_id: a }).expect(201)).body.student.id as string;
    const keep = await mk('Dina'); const go = await mk('Eli');
    const c = (await call('post', '/life/councils', adm).send({ class_id: a, period_code: 'T3', school_year: '2032-2033' }).expect(201)).body;
    await call('post', '/life/decisions', adm).send({ council_id: c.id, student_id: keep, decision: 'repeat' }).expect(201);
    await call('patch', `/life/councils/${c.id}`, adm).send({ status: 'validated' }).expect(200);
    await call('post', '/school/years', adm).send({ label: '2033-2034' }).expect(201);
    const r = (await call('post', '/school/years/2033-2034/promote', adm).send({ from: '2032-2033' }).expect(201)).body;
    expect(r.repeated).toBeGreaterThanOrEqual(1);
    const st = await studentsOf(); const cl = await klass('2033-2034');
    expect(cl.find((x: any) => x.id === st.find((s: any) => s.id === keep).class_id).name).toBe('5e A');       // stays at 5e
    expect(cl.find((x: any) => x.id === st.find((s: any) => s.id === go).class_id).name).toBe('4e A');         // moves to 4e
    await call('post', '/school/years/2033-2034/promote', adm).send({ from: 'bad' }).expect(400);
  });
});
