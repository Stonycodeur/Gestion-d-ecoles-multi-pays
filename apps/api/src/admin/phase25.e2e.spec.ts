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
process.env.SESSION_CHECK_TTL_MS = '0';
process.env.MODULES_DIR = join(__dirname, '../../../../packages/modules');

const enabled = !!process.env.DATABASE_URL && !!process.env.DATABASE_ADMIN_URL;
(enabled ? describe : describe.skip)('Phase 25 e2e: a disabled account or a closed session is refused at once', () => {
  jest.setTimeout(90000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string; let createdSchema = false;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const me = (t: string) => request(server).get('/me').set('Authorization', `Bearer ${t}`);
  const tok = async (n: number, sid?: string) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role: 'admin', tenant: 'e2e_sess25', session_id: sid })).body.access_token as string;

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    createdSchema = !(await admin.query("SELECT 1 FROM information_schema.schemata WHERE schema_name = 'auth'")).rowCount;
    await admin.query('CREATE SCHEMA IF NOT EXISTS auth');
    await admin.query('CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, banned_until timestamptz, deleted_at timestamptz)');
    await admin.query('CREATE TABLE IF NOT EXISTS auth.sessions (id uuid PRIMARY KEY, user_id uuid, not_after timestamptz)');
    await admin.query('DELETE FROM auth.sessions WHERE user_id = ANY($1)', [[U(2501), U(2502)]]); await admin.query('DELETE FROM auth.users WHERE id = ANY($1)', [[U(2501), U(2502)]]);
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9950)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_sess25 CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_sess25'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_sess25'");
    await request(server).post('/tenants').set('Authorization', `Bearer ${rootT}`).send({ slug: 'e2e_sess25', name: 'Collège Sessions', school_type: 'college', country_code: 'GA', school_year: '2031-2032' }).expect(201);
  });
  afterAll(async () => {
    await admin.query('DELETE FROM auth.sessions WHERE user_id = ANY($1)', [[U(2501), U(2502)]]); await admin.query('DELETE FROM auth.users WHERE id = ANY($1)', [[U(2501), U(2502)]]);
    if (createdSchema) await admin.query('DROP SCHEMA auth CASCADE');
    await app.close(); await admin.end();
  });

  it('an account unknown to the Supabase auth schema (Keycloak, sandbox) is not affected', async () => {
    await me(await tok(2503, U(2599))).expect(200);
  });

  it('closing the session of the token refuses the token at once; a new session works again', async () => {
    await admin.query('INSERT INTO auth.users(id) VALUES ($1)', [U(2501)]);
    await admin.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1,$2)', [U(2511), U(2501)]);
    const t = await tok(2501, U(2511));
    await me(t).expect(200);
    await admin.query('DELETE FROM auth.sessions WHERE user_id = $1', [U(2501)]);
    const r = await me(t).expect(401); expect(JSON.stringify(r.body)).toContain('session revoked');
    await admin.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1,$2)', [U(2512), U(2501)]);
    await me(await tok(2501, U(2512))).expect(200);
    await me(t).expect(401);   // the old token stays refused: its session is gone
  });

  it('a disabled (banned) or deleted account is refused even with a valid session or no session id', async () => {
    await admin.query('INSERT INTO auth.users(id) VALUES ($1)', [U(2502)]);
    await admin.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1,$2)', [U(2521), U(2502)]);
    const t = await tok(2502, U(2521)); const bare = await tok(2502);
    await me(t).expect(200); await me(bare).expect(200);
    await admin.query("UPDATE auth.users SET banned_until = 'infinity' WHERE id = $1", [U(2502)]);
    await me(t).expect(401); await me(bare).expect(401);
    await admin.query('UPDATE auth.users SET banned_until = NULL WHERE id = $1', [U(2502)]);
    await me(t).expect(200);
    await admin.query('UPDATE auth.users SET banned_until = now() - interval \'1 day\' WHERE id = $1', [U(2502)]);
    await me(t).expect(200);   // an expired ban no longer applies
    await admin.query('UPDATE auth.users SET deleted_at = now() WHERE id = $1', [U(2502)]);
    await me(bare).expect(401);
  });
});
