import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = 'http://localhost:3000';
/** The sandbox endpoint never issues a root token (by design), so the platform administrator's token is signed here with the CI test secret. */
const rootToken = () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-0000000000aa', roles: ['root_super_admin'], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 900 })}`;
  return `${head}.${createHmac('sha256', process.env.SANDBOX_JWT_SECRET ?? 'e'.repeat(40)).update(head).digest('base64url')}`;
};
const sandbox = async (page: import('@playwright/test').Page, body: object, tenant?: string) =>
  (await (await page.request.post(`${API}/auth/sandbox/token`, { data: body, headers: tenant ? { 'x-tenant': tenant } : {} })).json()).access_token as string;

/** A brand-new school: the administrator is guided, and each step ticks itself once the real data exists. */
test('a new school shows its set-up checklist and ticks identity once the school identity is saved', async ({ page }) => {
  const slug = `ga_new_${Date.now().toString(36)}`.slice(0, 40);
  const root = rootToken();
  const made = await page.request.post(`${API}/tenants`, { headers: { authorization: `Bearer ${root}` }, data: { slug, name: 'École neuve', school_type: 'college', country_code: 'GA', school_year: '2034-2035' } });
  expect(made.status()).toBe(201);

  await page.goto('/login');
  await page.getByRole('textbox').first().fill(slug);
  await page.locator('select').selectOption('admin');
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/');

  const card = page.getByRole('region', { name: /Mettre en service votre école|Set up your school/ });
  await expect(card).toBeVisible();
  const identity = card.getByRole('listitem').filter({ hasText: /Identité de l’école|School identity/ });
  await expect(identity).toContainText(/à faire|to do/);
  await expect(card.getByRole('listitem').filter({ hasText: /Élèves|Students/ })).toContainText(/à faire|to do/);

  const admin = await sandbox(page, { sub: '00000000-0000-4000-8000-0000000000ab', role: 'admin', tenant: slug }, slug);
  const saved = await page.request.put(`${API}/branding`, { headers: { authorization: `Bearer ${admin}`, 'x-tenant': slug }, data: { display_name: 'École neuve', primary_color: '#0f766e' } });
  expect(saved.status()).toBeLessThan(300);

  await page.reload();
  await expect(card.getByRole('listitem').filter({ hasText: /Identité de l’école|School identity/ })).toContainText(/fait|done/);
});
