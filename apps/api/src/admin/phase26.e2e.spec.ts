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
(enabled ? describe : describe.skip)('Phase 26 e2e: attendance by badge (QR / RFID)', () => {
  jest.setTimeout(120000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tokx = async (role: string, n: number, extra: Record<string, unknown> = {}) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_att26', ...extra })).body.access_token as string;
  let adm = ''; let hd = ''; let clsA = ''; let clsB = ''; let ada = ''; let bao = ''; let cleo = ''; let dee = ''; let adaT = '';

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9901)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_att26 CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_att26'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_att26'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_att26', name: 'Collège Badge', school_type: 'college', country_code: 'GA', school_year: '2032-2033' }).expect(201);
    adm = await tokx('admin', 2601); hd = await tokx('head', 2604);
    clsA = (await call('post', '/classes', adm).send({ name: '6e A', level_code: '6e', section: 'A', school_year: '2032-2033' }).expect(201)).body.id;
    clsB = (await call('post', '/classes', adm).send({ name: '6e B', level_code: '6e', section: 'B', school_year: '2032-2033' }).expect(201)).body.id;
    const mk = async (fn: string, cls: string) => (await call('post', '/students', adm).send({ first_name: fn, last_name: 'Badge', class_id: cls }).expect(201)).body.student.id as string;
    ada = await mk('Ada', clsA); bao = await mk('Bao', clsA); cleo = await mk('Cleo', clsA); dee = await mk('Dee', clsB);
    adaT = await tokx('student', 2602, { student_id: ada });
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  const badge = async (student: string, extra: Record<string, unknown> = {}) => (await call('post', '/attendance/badges', adm).send({ student_id: student, ...extra }).expect(201)).body;

  it('issues opaque QR codes, replaces the previous badge of the same kind, accepts an RFID uid', async () => {
    const b1 = await badge(ada); expect(b1.code).toMatch(/^[A-Za-z0-9_-]{8,64}$/); expect(b1.kind).toBe('qr');
    const b2 = await badge(ada); expect(b2.code).not.toBe(b1.code);
    const list = (await call('get', `/attendance/badges?student_id=${ada}`, adm).expect(200)).body;
    expect(list.filter((x: any) => x.active)).toHaveLength(1);
    await call('post', '/attendance/scan', hd).send({ code: b1.code }).expect(404);          // revoked
    const qr = (await call('get', `/attendance/badges/${list.find((x: any) => x.active).id}/qr`, adm).expect(200)).body; expect(qr.svg).toContain('<svg');
    await call('get', `/attendance/badges/${b1.id}/qr`, adm).expect(404);
    const rf = await badge(ada, { kind: 'rfid', code: 'RFID-04A1B2C3' }); expect(rf.code).toBe('RFID-04A1B2C3');
    await call('post', '/attendance/badges', adm).send({ student_id: ada, code: 'x y' }).expect(400);
    await call('post', '/attendance/badges', adaT).send({ student_id: ada }).expect(403);       // a student cannot issue badges
  });

  it('scan: present within the grace period, late creates an absence record, duplicate scans are ignored', async () => {
    const starts = '2032-10-04T08:00:00.000Z';
    const bAda = await badge(ada); const bBao = await badge(bao);
    const s1 = (await call('post', '/attendance/scan', hd).send({ code: bAda.code, at: '2032-10-04T07:58:00.000Z', starts_at: starts }).expect(201)).body;
    expect(s1.status).toBe('present'); expect(s1.duplicate).toBe(false);
    const s2 = (await call('post', '/attendance/scan', hd).send({ code: bBao.code, at: '2032-10-04T08:12:00.000Z', starts_at: starts }).expect(201)).body;
    expect(s2.status).toBe('late'); expect(s2.minutes_late).toBe(12); expect(s2.absence_id).toBeTruthy();
    const again = (await call('post', '/attendance/scan', hd).send({ code: bBao.code, at: '2032-10-04T08:20:00.000Z', starts_at: starts }).expect(201)).body;
    expect(again.duplicate).toBe(true);
    const att = (await call('get', `/students/${bao}/attendance`, adm).expect(200)).body; expect(JSON.stringify(att)).toContain('late');
    await call('post', '/attendance/scan', hd).send({ code: 'doesnotexist1' }).expect(404);
    await call('post', '/attendance/scan', hd).send({ code: bAda.code, at: 'nope' }).expect(400);
    await call('post', '/attendance/scan', adaT).send({ code: bAda.code }).expect(403);
  });

  it('closing the roll marks every student without an arrival scan as absent, once', async () => {
    const day = '2032-10-04';
    const before = (await call('get', `/attendance/roll?class_id=${clsA}&date=${day}`, hd).expect(200)).body;
    expect(before.find((x: any) => x.student_id === ada).status).toBe('present'); expect(before.find((x: any) => x.student_id === cleo).status).toBeNull();
    const r1 = (await call('post', '/attendance/close', hd).send({ class_id: clsA, on_date: day }).expect(201)).body;
    expect(r1.student_ids).toEqual([cleo]);        // Ada present, Bao late (already recorded)
    expect((await call('post', '/attendance/close', hd).send({ class_id: clsA, on_date: day }).expect(201)).body.absent).toBe(0);
    await call('post', '/attendance/close', hd).send({ class_id: clsA, on_date: '04/10/2032' }).expect(400);
    expect(dee).toBeTruthy(); expect(clsB).toBeTruthy();
  });

  it('a teacher of another class cannot scan or close this class', async () => {
    const tB = await tokx('teacher', 2603, { class_ids: [clsB] });
    const bAda = (await call('get', `/attendance/badges?student_id=${ada}`, adm).expect(200)).body.find((x: any) => x.active && x.kind === 'qr');
    await call('post', '/attendance/scan', tB).send({ code: bAda.code }).expect(403);
    await call('post', '/attendance/close', tB).send({ class_id: clsA, on_date: '2032-10-05' }).expect(403);
  });
});
