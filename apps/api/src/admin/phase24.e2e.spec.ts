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
(enabled ? describe : describe.skip)('Phase 24 e2e: online learning (courses, homework, plagiarism, proctored exams)', () => {
  jest.setTimeout(120000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tokx = async (role: string, n: number, extra: Record<string, unknown> = {}) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_lms24', ...extra })).body.access_token as string;
  let adm = ''; let clsA = ''; let clsB = ''; let ada = ''; let bao = ''; let cleo = ''; let adaT = ''; let baoT = ''; let cleoT = '';
  const TEXT = 'La photosynthèse est le processus par lequel les plantes vertes transforment la lumière du soleil en énergie chimique stockée dans le glucose';

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9900)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_lms24 CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_lms24'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_lms24'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_lms24', name: 'Collège LMS', school_type: 'college', country_code: 'GA', school_year: '2031-2032' }).expect(201);
    adm = await tokx('admin', 2401);
    const en = await call('post', '/modules/module-lms/enable', adm).send({}); if (en.status !== 201) throw new Error(`enable lms: ${en.status} ${JSON.stringify(en.body)}`);
    clsA = (await call('post', '/classes', adm).send({ name: '6e A', level_code: '6e', section: 'A', school_year: '2031-2032' }).expect(201)).body.id;
    clsB = (await call('post', '/classes', adm).send({ name: '6e B', level_code: '6e', section: 'B', school_year: '2031-2032' }).expect(201)).body.id;
    const mk = async (fn: string, cls: string) => (await call('post', '/students', adm).send({ first_name: fn, last_name: 'Test', class_id: cls }).expect(201)).body.student.id as string;
    ada = await mk('Ada', clsA); bao = await mk('Bao', clsA); cleo = await mk('Cleo', clsB);
    adaT = await tokx('student', 2402, { student_id: ada }); baoT = await tokx('student', 2403, { student_id: bao }); cleoT = await tokx('student', 2404, { student_id: cleo });
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  it('courses: draft is hidden from students, progress is tracked, other classes cannot see it', async () => {
    const c = (await call('post', '/lms/courses', adm).send({ title: 'Les plantes', subject: 'SVT', class_id: clsA }).expect(201)).body;
    expect((await call('get', '/lms/courses', adaT).expect(200)).body).toHaveLength(0);
    await call('patch', `/lms/courses/${c.id}`, adm).send({ published: true }).expect(200);
    const i1 = (await call('post', `/lms/courses/${c.id}/items`, adm).send({ title: 'Introduction', kind: 'lesson', content: 'Bienvenue', section: 'Chapitre 1' }).expect(201)).body;
    const i2 = (await call('post', `/lms/courses/${c.id}/items`, adm).send({ title: 'Vidéo', kind: 'video', url: 'https://example.org/v' }).expect(201)).body;
    await call('post', `/lms/courses/${c.id}/items`, adm).send({ title: 'Mauvais lien', kind: 'link', url: 'javascript:alert(1)' }).expect(400);
    const mine = (await call('get', '/lms/courses', adaT).expect(200)).body; expect(mine).toHaveLength(1); expect(mine[0].progress).toBe(0);
    expect((await call('post', `/lms/items/${i1.id}/complete`, adaT).expect(201)).body.progress).toBe(50);
    await call('post', `/lms/items/${i1.id}/complete`, adaT).expect(201);
    expect((await call('get', `/lms/courses/${c.id}`, adaT).expect(200)).body.items.filter((i: any) => i.done)).toHaveLength(1);
    expect((await call('get', '/lms/courses', cleoT).expect(200)).body).toHaveLength(0);
    await call('get', `/lms/courses/${c.id}`, cleoT).expect(404);
    await call('post', `/lms/items/${i2.id}/complete`, cleoT).expect(404);
    const st = (await call('get', `/lms/courses/${c.id}/students`, adm).expect(200)).body;
    expect(st.find((x: any) => x.student_id === ada).progress).toBe(50); expect(st.find((x: any) => x.student_id === bao).progress).toBe(0);
    await call('get', `/lms/courses/${c.id}/students`, adaT).expect(403);
    await call('post', '/lms/courses', await tokx('teacher', 2405, { class_ids: [clsB] })).send({ title: 'Hors classe', class_id: clsA }).expect(403);
  });

  it('virtual classes get a video room and are visible to their class only', async () => {
    const v = (await call('post', '/lms/virtual-classes', adm).send({ class_id: clsA, title: 'Révisions', starts_at: new Date(Date.now() + 86400000).toISOString(), duration_min: 45 }).expect(201)).body;
    expect(v.room_url).toMatch(/^https:\/\/meet\.jit\.si\//);
    expect((await call('get', '/lms/virtual-classes', adaT).expect(200)).body).toHaveLength(1);
    expect((await call('get', '/lms/virtual-classes', cleoT).expect(200)).body).toHaveLength(0);
    await call('post', '/lms/virtual-classes', adm).send({ class_id: clsA, title: 'x', starts_at: 'pas une date' }).expect(400);
  });

  it('homework: late rule, plagiarism flag hidden from students, grading bounds, no replacement after grading', async () => {
    const a = (await call('post', '/lms/assignments', adm).send({ class_id: clsA, title: 'Photosynthèse', due_at: new Date(Date.now() + 86400000).toISOString(), max_score: 20 }).expect(201)).body;
    const sa = (await call('post', `/lms/assignments/${a.id}/submit`, adaT).send({ content: TEXT }).expect(201)).body;
    const copy = TEXT.toUpperCase();
    await call('post', `/lms/assignments/${a.id}/submit`, baoT).send({ content: copy }).expect(201);
    const list = (await call('get', `/lms/assignments/${a.id}/submissions`, adm).expect(200)).body;
    expect(list[0].last_name).toBe('Test'); expect(list[0].plagiarism_score).toBeGreaterThanOrEqual(90); expect(list.find((x: any) => x.student_id === ada).plagiarism_score).toBe(0);
    const own = (await call('get', `/lms/assignments/${a.id}/submissions`, baoT).expect(200)).body; expect(own).toHaveLength(1); expect(own[0].plagiarism_score).toBeUndefined();
    await call('post', `/lms/assignments/${a.id}/submit`, cleoT).send({ content: TEXT }).expect(403);
    await call('post', `/lms/assignments/${a.id}/submit`, adm).send({ content: TEXT }).expect(403);
    await call('patch', `/lms/submissions/${sa.id}/grade`, adm).send({ score: 25 }).expect(400);
    await call('patch', `/lms/submissions/${sa.id}/grade`, adaT).send({ score: 20 }).expect(403);
    expect((await call('patch', `/lms/submissions/${sa.id}/grade`, adm).send({ score: 17.5, feedback: 'Très bien' }).expect(200)).body.score).toBe('17.5');
    await call('post', `/lms/assignments/${a.id}/submit`, adaT).send({ content: 'autre texte' }).expect(409);
    const late = (await call('post', '/lms/assignments', adm).send({ class_id: clsA, title: 'Trop tard', due_at: new Date(Date.now() - 3600000).toISOString() }).expect(201)).body;
    await call('post', `/lms/assignments/${late.id}/submit`, adaT).send({ content: 'x' }).expect(409);
    const flagged = (await call('get', '/lms/assignments', adm).expect(200)).body.find((x: any) => x.id === a.id); expect(flagged.flagged_count).toBe(1);
  });

  it('question bank and proctored exam: answers never leave the server, auto grading, events, results', async () => {
    const q1 = (await call('post', '/lms/questions', adm).send({ subject: 'SVT', kind: 'mcq', prompt: 'Quel gaz les plantes absorbent-elles ?', options: ['Oxygène', 'Dioxyde de carbone', 'Azote'], answer: 1, points: 2 }).expect(201)).body;
    const q2 = (await call('post', '/lms/questions', adm).send({ subject: 'SVT', kind: 'truefalse', prompt: 'Les plantes respirent la nuit', answer: true }).expect(201)).body;
    const q3 = (await call('post', '/lms/questions', adm).send({ subject: 'SVT', kind: 'short', prompt: 'Pigment vert ?', answer: ['chlorophylle'], points: 2 }).expect(201)).body;
    await call('post', '/lms/questions', adm).send({ subject: 'SVT', kind: 'mcq', prompt: 'x', options: ['a', 'b'], answer: 5 }).expect(400);
    await call('post', '/lms/questions', adm).send({ subject: 'SVT', kind: 'truefalse', prompt: 'x', answer: 'oui' }).expect(400);
    await call('get', '/lms/questions', adaT).expect(403);
    expect((await call('get', '/lms/questions?kind=short', adm).expect(200)).body).toHaveLength(1);

    const ex = (await call('post', '/lms/exams', adm).send({ class_id: clsA, title: 'Contrôle SVT', starts_at: new Date(Date.now() - 60000).toISOString(), duration_min: 60, question_ids: [q1.id, q2.id, q3.id] }).expect(201)).body;
    await call('post', `/lms/exams/${ex.id}/start`, adaT).expect(404);
    expect((await call('get', '/lms/exams', adaT).expect(200)).body).toHaveLength(0);
    await call('post', `/lms/exams/${ex.id}/publish`, adm).expect(201);
    await call('post', `/lms/exams/${ex.id}/publish`, adm).expect(409);
    await call('post', `/lms/exams/${ex.id}/start`, cleoT).expect(403);
    const s = (await call('post', `/lms/exams/${ex.id}/start`, adaT).expect(201)).body;
    expect(s.questions).toHaveLength(3); expect(JSON.stringify(s)).not.toContain('"answer"'); expect(JSON.stringify(s)).not.toContain('chlorophylle');
    const again = (await call('post', `/lms/exams/${ex.id}/start`, adaT).expect(201)).body; expect(again.attempt_id).toBe(s.attempt_id); expect(again.questions.map((x: any) => x.id)).toEqual(s.questions.map((x: any) => x.id));
    expect((await call('post', `/lms/attempts/${s.attempt_id}/events`, adaT).send({ kind: 'tab_hidden' }).expect(201)).body.recorded).toBe(true);
    await call('post', `/lms/attempts/${s.attempt_id}/events`, adaT).send({ kind: 'bogus' }).expect(400);
    await call('post', `/lms/attempts/${s.attempt_id}/events`, baoT).send({ kind: 'copy' }).expect(404);
    await call('post', `/lms/attempts/${s.attempt_id}/finish`, baoT).send({ answers: {} }).expect(404);
    for (const m of ['module-oaa', 'module-gamification']) await call('post', `/modules/${m}/enable`, adm).send({});   // the handed-in exam feeds XP and the OAA
    const fin = (await call('post', `/lms/attempts/${s.attempt_id}/finish`, adaT).send({ answers: { [q1.id]: 1, [q2.id]: false, [q3.id]: ' Chlorophylle ' } }).expect(201)).body;
    expect(fin).toMatchObject({ score: 4, max: 5, percent: 80, late: false });
    expect(fin.xp).toBeGreaterThan(0);
    await call('post', `/lms/attempts/${s.attempt_id}/finish`, adaT).send({ answers: {} }).expect(409);
    await call('post', `/lms/exams/${ex.id}/start`, adaT).expect(409);
    const mine = (await call('get', '/lms/exams', adaT).expect(200)).body[0]; expect(mine.score).toBe('4'); expect(mine.submitted_at).toBeTruthy();
    const res = (await call('get', `/lms/exams/${ex.id}/results`, adm).expect(200)).body.results; expect(res).toHaveLength(1); expect(res[0].percent).toBe(80); expect(res[0].proctoring.level).toBe('low'); expect(res[0].proctoring.counts.tab_hidden).toBe(1);
    await call('get', `/lms/exams/${ex.id}/results`, adaT).expect(403);
    await call('delete', `/lms/questions/${q1.id}`, adm).expect(409);
    await call('delete', `/lms/exams/${ex.id}`, adm).expect(409);
    await call('post', `/lms/exams/${ex.id}/close`, adm).expect(201);
  });

  it('an exam outside its time window cannot be started', async () => {
    const q = (await call('post', '/lms/questions', adm).send({ subject: 'SVT', kind: 'truefalse', prompt: 'Futur', answer: true }).expect(201)).body;
    const future = (await call('post', '/lms/exams', adm).send({ class_id: clsA, title: 'Demain', starts_at: new Date(Date.now() + 86400000).toISOString(), question_ids: [q.id] }).expect(201)).body;
    await call('post', `/lms/exams/${future.id}/publish`, adm).expect(201);
    await call('post', `/lms/exams/${future.id}/start`, baoT).expect(409);
    const over = (await call('post', '/lms/exams', adm).send({ class_id: clsA, title: 'Hier', starts_at: new Date(Date.now() - 2 * 86400000).toISOString(), duration_min: 30, question_ids: [q.id] }).expect(201)).body;
    await call('post', `/lms/exams/${over.id}/publish`, adm).expect(201);
    await call('post', `/lms/exams/${over.id}/start`, baoT).expect(409);
    await call('post', '/lms/exams', adm).send({ class_id: clsA, title: 'vide', starts_at: new Date().toISOString(), question_ids: [U(1)] }).expect(404);
  });
});
