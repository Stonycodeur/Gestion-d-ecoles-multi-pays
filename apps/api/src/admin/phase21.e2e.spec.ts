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
(enabled ? describe : describe.skip)('Phase 21 e2e: school life (discipline, councils, canteen, transport, library, infirmary)', () => {
  jest.setTimeout(90000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string; let perms: any;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const tok = async (role: string, tenant: string, n: number) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant })).body.access_token as string;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);

  let adm = ''; let head_ = ''; let tea = ''; let eduT = ''; let stuT = ''; let stu2T = ''; let parT = ''; let parOtherT = ''; let acc = '';
  let cls = ''; let s1 = ''; let s2 = ''; let other = '';
  const tokx = async (role: string, n: number, extra: object = {}) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_life', ...extra })).body.access_token as string;

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9600)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_life CASCADE'); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_life'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_life', name: 'Lycée Vie scolaire', school_type: 'lycee', country_code: 'GA' }).expect(201);
    adm = await tokx('admin', 91);
    cls = (await call('post', '/classes', adm).send({ name: '2nde A', level_code: '2nde', school_year: '2026-2027' }).expect(201)).body.id;
    s1 = (await call('post', '/students', adm).send({ first_name: 'Ada', last_name: 'Obiang', class_id: cls }).expect(201)).body.student.id;
    s2 = (await call('post', '/students', adm).send({ first_name: 'Luc', last_name: 'Ndong', class_id: cls }).expect(201)).body.student.id;
    other = (await call('post', '/classes', adm).send({ name: '2nde B', level_code: '2nde', school_year: '2026-2027' }).expect(201)).body.id;
    head_ = await tokx('head', 92); eduT = await tokx('education_assistant', 93); acc = await tokx('accountant', 97);
    tea = await tokx('teacher', 94, { class_ids: [cls] });
    stuT = await tokx('student', 95, { student_id: s1 }); stu2T = await tokx('student', 98, { student_id: s2 });
    parT = await tokx('guardian', 96, { child_ids: [s1] }); parOtherT = await tokx('guardian', 99, { child_ids: [s2] });
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  it('is off until the school enables the module', async () => {
    await call('get', '/life/menus', adm).expect(403);
    await call('post', '/modules/module-school-life/enable', adm).expect(201);
    await call('get', '/life/menus', adm).expect(200);
    await call('get', '/life/unknown', adm).expect(404);
  });

  it('discipline: a teacher reports, the direction validates, students and parents see only their own validated record', async () => {
    const inc = (await call('post', '/life/incidents', tea).send({ student_id: s1, description: 'Bavardage répété', kind: 'incident', status: 'validated' }).expect(201)).body;
    expect(inc.status).toBe('open');                                                                                            // a teacher cannot validate
    await call('post', '/life/incidents', tea).send({ student_id: s1, description: 'x', kind: 'sanction' }).expect(403);
    await call('get', '/life/incidents', tea).expect(403);                                                                       // a teacher does not read the record
    await call('patch', `/life/incidents/${inc.id}`, tea).send({ status: 'validated' }).expect(403);
    expect((await call('get', '/life/incidents', stuT).expect(200)).body).toHaveLength(0);                                       // open: not visible yet
    const done = (await call('patch', `/life/incidents/${inc.id}`, head_).send({ status: 'validated', sanction_type: 'avertissement' }).expect(200)).body;
    expect(done.status).toBe('validated'); expect(done.decided_by).toBe(U(92));
    expect((await call('get', '/life/incidents', stuT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/life/incidents', stu2T).expect(200)).body).toHaveLength(0);                                      // another student: nothing
    expect((await call('get', '/life/incidents', parT).expect(200)).body).toHaveLength(1);
    await call('get', `/life/incidents?student_id=${s1}`, parOtherT).expect(403);                                                 // not their child
    await call('post', '/life/incidents', stuT).send({ student_id: s1, description: 'x' }).expect(403);                           // students cannot write
    await call('get', '/life/incidents', acc).expect(403);
    await call('post', '/life/incidents', adm).send({ student_id: s1, description: 'Encouragement', kind: 'reward', points: 5 }).expect(201);
    await call('post', '/life/incidents', adm).send({ student_id: s1, description: '', kind: 'reward' }).expect(400);
    await call('post', '/life/incidents', adm).send({ student_id: s1, description: 'ok', kind: 'bad' }).expect(400);
  });

  it('class council: decisions are closed once the direction validates; teachers read their own classes only', async () => {
    const c = (await call('post', '/life/councils', head_).send({ class_id: cls, period_code: 'T1', school_year: '2026-2027', held_on: '2026-12-15' }).expect(201)).body;
    await call('post', '/life/councils', head_).send({ class_id: cls, period_code: 'T1', school_year: '2026-2027' }).expect(409);
    await call('post', '/life/councils', tea).send({ class_id: cls, period_code: 'T2', school_year: '2026-2027' }).expect(403);
    const o = (await call('post', '/life/councils', head_).send({ class_id: other, period_code: 'T1', school_year: '2026-2027' }).expect(201)).body;
    const mine = (await call('get', '/life/councils', tea).expect(200)).body; expect(mine.map((x: any) => x.id)).toEqual([c.id]); expect(mine.some((x: any) => x.id === o.id)).toBe(false);
    await call('post', '/life/decisions', head_).send({ council_id: c.id, student_id: s1, decision: 'congratulations', appreciation: 'Très bon trimestre' }).expect(201);
    await call('post', '/life/decisions', head_).send({ council_id: c.id, student_id: s1, decision: 'passage' }).expect(409);       // one decision per student
    expect((await call('get', '/life/decisions', parT).expect(200)).body).toHaveLength(0);                                       // draft: hidden
    await call('patch', `/life/councils/${c.id}`, head_).send({ status: 'validated' }).expect(200);
    expect((await call('get', '/life/decisions', parT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/life/decisions', stu2T).expect(200)).body).toHaveLength(0);
    await call('post', '/life/decisions', head_).send({ council_id: c.id, student_id: s2, decision: 'passage' }).expect(409);       // closed
    await call('get', '/life/councils', stuT).expect(403);
  });

  it('canteen and transport: menus are open to read, subscriptions are private, a full route refuses', async () => {
    await call('post', '/life/menus', eduT).send({ on_date: '2026-12-01', meal: 'lunch', items: 'Riz, poisson, banane', price: 500 }).expect(201);
    await call('post', '/life/menus', eduT).send({ on_date: '2026-12-01', meal: 'lunch', items: 'doublon' }).expect(409);
    expect((await call('get', '/life/menus', parT).expect(200)).body).toHaveLength(1);
    await call('post', '/life/menus', parT).send({ on_date: '2026-12-02', items: 'x' }).expect(403);
    await call('post', '/life/canteen-subscriptions', acc).send({ student_id: s1, plan: 'monthly' }).expect(201);
    await call('post', '/life/canteen-meals', eduT).send({ student_id: s1, on_date: '2026-12-01' }).expect(201);
    expect((await call('get', '/life/canteen-subscriptions', parT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/life/canteen-subscriptions', parOtherT).expect(200)).body).toHaveLength(0);
    const r = (await call('post', '/life/routes', adm).send({ name: 'Ligne Nord', stops: ['Marché', 'Lycée'], capacity: 1, morning_time: '06:45' }).expect(201)).body;
    await call('post', '/life/transport-subscriptions', adm).send({ student_id: s1, route_id: r.id, stop_name: 'Marché' }).expect(201);
    await call('post', '/life/transport-subscriptions', adm).send({ student_id: s2, route_id: r.id }).expect(409);                 // full
    expect((await call('get', '/life/routes', stuT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/life/transport-subscriptions', stu2T).expect(200)).body).toHaveLength(0);
  });

  it('library: loans respect the number of copies and a return frees the copy', async () => {
    const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);   // never a fixed calendar date: loaned_on defaults to today
    const due = iso(14); const today = iso(0);
    const b = (await call('post', '/life/books', eduT).send({ title: 'Le Petit Prince', author: 'Saint-Exupéry', copies: 1 }).expect(201)).body;
    const l = (await call('post', '/life/loans', eduT).send({ book_id: b.id, student_id: s1, due_on: due }).expect(201)).body;
    await call('post', '/life/loans', eduT).send({ book_id: b.id, student_id: s2, due_on: due }).expect(409);              // no copy left
    await call('post', '/life/loans', eduT).send({ book_id: b.id, student_id: s2, loaned_on: '2026-12-10', due_on: '2026-12-01' }).expect(409);
    expect((await call('get', '/life/loans', stuT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/life/loans', stu2T).expect(200)).body).toHaveLength(0);
    await call('patch', `/life/loans/${l.id}`, eduT).send({ returned_on: today }).expect(200);
    await call('post', '/life/loans', eduT).send({ book_id: b.id, student_id: s2, due_on: due }).expect(201);
  });

  it('infirmary: health data reaches the care team, the direction and the child’s own parents only', async () => {
    await call('post', '/life/visits', eduT).send({ student_id: s1, reason: 'Maux de tête', care: 'Repos', outcome: 'sent_home', guardian_notified: true }).expect(201);
    await call('post', '/life/visits', tea).send({ student_id: s1, reason: 'x' }).expect(403);
    await call('get', '/life/visits', tea).expect(403); await call('get', '/life/visits', acc).expect(403);
    expect((await call('get', '/life/visits', parT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/life/visits', parOtherT).expect(200)).body).toHaveLength(0);
    expect((await call('get', '/life/visits', stu2T).expect(200)).body).toHaveLength(0);
    expect((await call('get', '/life/visits', head_).expect(200)).body).toHaveLength(1);
    const other = await request(server).post('/auth/sandbox/token').send({ sub: U(150), role: 'admin', tenant: 'ga_lycee' });
    await call('get', '/life/visits', other.body.access_token).expect(403);                                                        // another school: module off / cross-tenant
  });
});
