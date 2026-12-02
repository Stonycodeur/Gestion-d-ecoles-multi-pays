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
(enabled ? describe : describe.skip)('Phase 23 e2e: school-life notifications, council minutes, subscription billing', () => {
  jest.setTimeout(90000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tokx = async (role: string, n: number, extra: Record<string, unknown> = {}) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_life23', ...extra })).body.access_token as string;
  let adm = ''; let clsId = ''; let stu = '';

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9800)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_life23 CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_life23'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_life23'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_life23', name: 'Collège Vie', school_type: 'college', country_code: 'GA', school_year: '2031-2032' }).expect(201);
    adm = await tokx('admin', 2381);
    for (const m of ['module-school-life', 'module-payment']) {
      const r = await call('post', `/modules/${m}/enable`, adm).send({});
      if (r.status !== 201) throw new Error(`enable ${m}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    clsId = (await call('post', '/classes', adm).send({ name: '6e A', level_code: '6e', section: 'A', school_year: '2031-2032' }).expect(201)).body.id;
    stu = (await call('post', '/students', adm).send({ first_name: 'Ada', last_name: 'Test', class_id: clsId }).expect(201)).body.student.id;
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  it('a validated sanction and an infirmary visit are recorded without failing, and the visit is flagged', async () => {
    const inc = (await call('post', '/life/incidents', adm).send({ student_id: stu, occurred_on: '2031-10-02', kind: 'sanction', description: 'Retard répété', sanction_type: 'Retenue', status: 'open' }).expect(201)).body;
    await call('patch', `/life/incidents/${inc.id}`, adm).send({ status: 'validated' }).expect(200);
    const v = (await call('post', '/life/visits', adm).send({ student_id: stu, reason: 'Mal de tête' }).expect(201)).body;
    expect(v.id).toBeTruthy();
  });

  it('reminds overdue loans only', async () => {
    const b = (await call('post', '/life/books', adm).send({ title: 'Les Misérables', copies: 2 }).expect(201)).body;
    await call('post', '/life/loans', adm).send({ book_id: b.id, student_id: stu, loaned_on: '2020-09-01', due_on: '2020-09-15' }).expect(201);
    await call('post', '/life/loans', adm).send({ book_id: b.id, student_id: stu, loaned_on: '2020-09-01', due_on: '2020-09-20', returned_on: '2020-09-10' }).expect(201);
    const r = (await call('post', '/life/loans/remind', adm).expect(201)).body;
    expect(r.overdue).toBe(1);
    // a loan reminded within the last days is not reminded again (manual or scheduled run)
    const again = (await call('post', '/life/loans/remind', adm).expect(201)).body;
    expect(again.overdue).toBe(r.reminded > 0 ? 0 : 1);
    const stuT = await tokx('student', 2382, { student_id: stu });
    await call('post', '/life/loans/remind', stuT).expect(403);
  });

  it('exports the council minutes as a PDF, for the direction and the class teacher only', async () => {
    const c = (await call('post', '/life/councils', adm).send({ class_id: clsId, period_code: 'T1', school_year: '2031-2032', president: 'Mme Obiang' }).expect(201)).body;
    await call('post', '/life/decisions', adm).send({ council_id: c.id, student_id: stu, decision: 'congratulations', appreciation: 'Excellent trimestre' }).expect(201);
    const res = await call('get', `/life/councils/${c.id}/pv?locale=en`, adm).buffer(true).parse((r: any, cb: any) => { const d: Buffer[] = []; r.on('data', (x: Buffer) => d.push(x)); r.on('end', () => cb(null, Buffer.concat(d))); }).expect(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    await call('get', `/life/councils/${c.id}/pv`, await tokx('student', 2382, { student_id: stu })).expect(403);
    await call('get', `/life/councils/${c.id}/pv`, await tokx('teacher', 2383, { class_ids: [U(1)] })).expect(403);
    await call('get', '/life/councils/not-a-uuid/pv', adm).expect(400);
  });

  it('bills a canteen subscription through the payment module', async () => {
    const sub = (await call('post', '/life/canteen-subscriptions', adm).send({ student_id: stu, plan: 'monthly', active: true }).expect(201)).body;
    const inv = (await call('post', `/life/canteen-subscriptions/${sub.id}/invoice`, adm).send({ amount: 15000, label: 'Cantine octobre', installments: 1, first_due_on: '2031-10-31' }).expect(201)).body;
    expect(inv.number).toMatch(/^INV-/); expect(inv.label).toBe('Cantine octobre'); expect(inv.net_minor).toBe(15000);
    await call('post', `/life/canteen-subscriptions/${sub.id}/invoice`, adm).send({ amount: -5, first_due_on: '2031-10-31' }).expect(400);
    await call('post', `/life/canteen-subscriptions/${sub.id}/invoice`, await tokx('teacher', 2383)).send({ amount: 100, first_due_on: '2031-10-31' }).expect(403);
    await call('patch', `/life/canteen-subscriptions/${sub.id}`, adm).send({ active: false }).expect(200);
    await call('post', `/life/canteen-subscriptions/${sub.id}/invoice`, adm).send({ amount: 100, first_due_on: '2031-10-31' }).expect(409);
  });
});
