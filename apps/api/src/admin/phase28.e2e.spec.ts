import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SignJWT } from 'jose';
import { join } from 'node:path';
import { Pool } from 'pg';
import { SandboxProvider } from '../payments/providers';

process.env.RATE_LIMIT_PER_MIN = '5000'; process.env.RATE_LIMIT_AUTH_PER_MIN = '1000';
const SECRET = 'w'.repeat(40);
process.env.AUTH_MODE = 'sandbox';
process.env.SANDBOX_JWT_SECRET = SECRET;
process.env.PAYMENT_WEBHOOK_SECRET = 'p'.repeat(32);
process.env.MODULES_DIR = join(__dirname, '../../../../packages/modules');

const enabled = !!process.env.DATABASE_URL && !!process.env.DATABASE_ADMIN_URL;
(enabled ? describe : describe.skip)('Phase 28 e2e: PayPal, exchange rates and charge currency', () => {
  jest.setTimeout(120000);
  let app: INestApplication; let server: any; let admin: Pool; let rootT: string;
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, t: string) => (request(server) as any)[m](path).set('Authorization', `Bearer ${t}`);
  const tokx = async (role: string, n: number, extra: Record<string, unknown> = {}) => (await request(server).post('/auth/sandbox/token').send({ sub: U(n), role, tenant: 'e2e_fx28', ...extra })).body.access_token as string;
  let adm = ''; let guard = ''; let stu = '';

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
    const { AppModule } = await import('../app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false }); (await import('../core/security')).applySecurity(app); await app.init(); server = app.getHttpServer();
    rootT = await new SignJWT({ roles: ['root_super_admin'] }).setSubject(U(9903)).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
    await admin.query('DROP SCHEMA IF EXISTS tenant_e2e_fx28 CASCADE'); await admin.query("DELETE FROM school_years WHERE tenant_slug = 'e2e_fx28'"); await admin.query("DELETE FROM tenants WHERE slug = 'e2e_fx28'");
    await call('post', '/tenants', rootT).send({ slug: 'e2e_fx28', name: 'Collège Devises', school_type: 'college', country_code: 'GA', school_year: '2034-2035' }).expect(201);
    adm = await tokx('admin', 2801);
    const r = await call('post', '/modules/module-payment/enable', adm).send({}); if (r.status !== 201) throw new Error(`enable module-payment: ${r.status} ${JSON.stringify(r.body)}`);
    const cls = (await call('post', '/classes', adm).send({ name: '6e A', level_code: '6e', section: 'A', school_year: '2034-2035' }).expect(201)).body.id;
    stu = (await call('post', '/students', adm).send({ first_name: 'Ada', last_name: 'Devise', class_id: cls }).expect(201)).body.student.id;
    guard = await tokx('guardian', 2802, { child_ids: [stu] });
  });
  afterAll(async () => { await app.close(); await admin.end(); });

  const invoice = async (amount: number) => (await call('post', '/invoices', adm).send({ student_id: stu, amount, label: 'Scolarité', installments: 1, first_due_on: '2034-10-31' }).expect(201)).body;

  it('PayPal is offered next to the other methods; the CFA franc parity is the only seeded rate', async () => {
    const cfg = (await call('get', '/payments/config', guard).expect(200)).body;
    expect(cfg.currency).toBe('XAF'); expect(cfg.methods.map((m: any) => m.code)).toEqual(expect.arrayContaining(['paypal', 'stripe', 'airtel_money']));
    const rates = (await call('get', '/payments/rates', adm).expect(200)).body;
    expect(rates).toEqual(expect.arrayContaining([expect.objectContaining({ base: 'EUR', quote: 'XAF', rate: 655.957 })]));
  });

  it('only the platform sets exchange rates, with validation and audit', async () => {
    await call('put', '/payments/rates', adm).send({ base: 'EUR', quote: 'USD', rate: 1.1 }).expect(403);
    await call('put', '/payments/rates', rootT).set('X-Tenant', 'e2e_fx28').send({ base: 'EUR', quote: 'EUR', rate: 1 }).expect(400);
    await call('put', '/payments/rates', rootT).set('X-Tenant', 'e2e_fx28').send({ base: 'EUR', quote: 'USD', rate: -2 }).expect(400);
    await call('put', '/payments/rates', rootT).set('X-Tenant', 'e2e_fx28').send({ base: 'eur', quote: 'usd', rate: 1.1 }).expect(200);
    expect((await call('get', '/payments/rates', adm).expect(200)).body).toEqual(expect.arrayContaining([expect.objectContaining({ base: 'EUR', quote: 'USD', rate: 1.1 })]));
    const log = await admin.query("SELECT count(*)::int AS c FROM audit_logs WHERE action = 'payment.rate.set' AND entity_id = 'EUR/USD'"); expect(log.rows[0].c).toBeGreaterThan(0);
  });

  it('PayPal charges a converted amount (XAF is not a PayPal currency); a method that accepts XAF is not converted', async () => {
    const inv = await invoice(100000);
    const pp = (await call('post', `/invoices/${inv.id}/pay`, guard).send({ method: 'paypal' }).expect(201)).body;
    expect(pp.payment.amount_minor).toBe(100000); expect(pp.payment.currency).toBe('XAF');
    expect(pp.payment.charge_currency).toBe('EUR'); expect(pp.payment.charge_amount_minor).toBe(15245);   // 152.45 EUR, rounded up
    const st = (await call('post', `/invoices/${(await invoice(5000)).id}/pay`, guard).send({ method: 'stripe' }).expect(201)).body;
    expect(st.payment.charge_currency).toBeNull();
    // the confirmation goes through the same webhook path and checks the CHARGED amount
    const ok = (await call('post', `/payments/${pp.payment.id}/sandbox-confirm`, guard).send({}).expect(201)).body;
    expect(ok.status).toBe('succeeded');
    expect((await call('get', `/invoices/${inv.id}`, adm).expect(200)).body.outstanding_minor).toBe(0);
  });

  it('a webhook carrying the invoice amount instead of the charged amount is ignored', async () => {
    const inv = await invoice(100000);
    const pp = (await call('post', `/invoices/${inv.id}/pay`, guard).send({ method: 'paypal' }).expect(201)).body;
    const ev = SandboxProvider.signedEvent(pp.payment.provider_ref, 'succeeded', 100000);
    const res = await request(server).post('/payments/webhooks/paypal/e2e_fx28').set(ev.headers).set('content-type', 'application/json').send(ev.body).expect(201);
    expect(res.body.ignored).toBe('amount mismatch');
    const good = SandboxProvider.signedEvent(pp.payment.provider_ref, 'succeeded', 15245);
    const res2 = await request(server).post('/payments/webhooks/paypal/e2e_fx28').set(good.headers).set('content-type', 'application/json').send(good.body).expect(201);
    expect(res2.body.status).toBe('succeeded');
    const again = await request(server).post('/payments/webhooks/paypal/e2e_fx28').set(good.headers).set('content-type', 'application/json').send(good.body).expect(201);
    expect(again.body.duplicate).toBe(true);
  });
});
