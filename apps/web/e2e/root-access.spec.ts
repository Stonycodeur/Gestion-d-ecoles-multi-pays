import { createHmac } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * The root super-admin must reach every screen and every management form, in every school.
 * Its token cannot be issued by the sandbox endpoint (by design), so it is signed here with the CI test secret.
 * Besides the menu, EVERY static route of the application is opened, so that no page can resist the root.
 */
const rootToken = () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-0000000000aa', roles: ['root_super_admin'], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3000 })}`;
  return `${head}.${createHmac('sha256', process.env.SANDBOX_JWT_SECRET ?? 'e'.repeat(40)).update(head).digest('base64url')}`;
};
const ERROR_TEXT = /Application error|Something went wrong|Une erreur est survenue|Unhandled Runtime Error|This page could not be found|Internal Server Error|Accès refusé|Forbidden|Access denied/i;
const IGNORED = /favicon|ServiceWorker|service worker|Failed to load resource: the server responded with a status of (401|403|404|501)|net::ERR_|DevTools|Download the React DevTools/i;

/** Static routes of the Next app (no dynamic segment), read from the source tree. */
function routes(dir = join(process.cwd(), 'app'), base = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (!statSync(p).isDirectory() || name.startsWith('[') || name.startsWith('(') || name.startsWith('_')) continue;
    if (readdirSync(p).includes('page.tsx')) out.push(`${base}/${name}`);
    out.push(...routes(p, `${base}/${name}`));
  }
  return out;
}
const SKIP = /^\/(login|auth)(\/|$)/;

async function asRoot(page: Page, school: string) {
  const token = rootToken();
  await page.addInitScript(([t, s]) => {
    sessionStorage.setItem('em_session', JSON.stringify({ school: 'root', token: t }));
    sessionStorage.setItem('em_ctx', s);
  }, [token, school]);
}

function watch(page: Page, problems: string[], where: () => string) {
  page.on('pageerror', (e) => problems.push(`${where()}: uncaught ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORED.test(m.text())) problems.push(`${where()}: console ${m.text().slice(0, 200)}`); });
  page.on('response', async (r) => {
    if (r.status() === 400 || r.status() === 403 || r.status() >= 500) {
      if (r.status() === 501) return;
      const text = await r.text().catch(() => '');
      if (r.status() === 403 && /not enabled for this school/.test(text)) return;                              // a module the school has not switched on: the page must say so (checked below)
      if (r.status() === 403 && /\/gps\/students\/[^/]+\/(live|events)/.test(r.url()) && /no active consent/.test(text)) return;   // children's location: parent consent, even for the root (see docs/DECISIONS.md)
      problems.push(`${where()}: ${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')} ${text.slice(0, 160)}`);
    }
  });
}

for (const school of ['ga_lycee', 'ga_universite']) {
  test(`root in ${school}: the menu and every route of the application open without refusal`, async ({ page }) => {
    test.setTimeout(480_000);
    const problems: string[] = []; let where = '';
    watch(page, problems, () => where);
    await asRoot(page, school);
    await page.goto('/'); await page.waitForLoadState('networkidle');
    const menu = await page.locator('nav[aria-label] a[href^="/"]').evaluateAll((els) => els.map((a) => (a as HTMLAnchorElement).getAttribute('href') as string));
    expect(menu.length, 'the root sees a menu').toBeGreaterThan(10);
    const all = [...new Set([...menu, ...routes()])].filter((h) => h !== '/' && !SKIP.test(h));
    for (const href of all) {
      where = href;
      await page.goto(href); await page.waitForLoadState('networkidle');
      if (new URL(page.url()).pathname.startsWith('/login')) problems.push(`${href}: sent back to the login`);
      const body = (await page.locator('body').innerText()).trim();
      if (ERROR_TEXT.test(body)) problems.push(`${href}: error or refusal screen — ${body.slice(0, 120).replace(/\s+/g, ' ')}`);
      if (body.length < 20) problems.push(`${href}: blank page`);
    }
    expect(problems, `${all.length} routes\n${problems.join('\n')}`).toEqual([]);
  });
}

test('root sees the management forms of every area (it may act, not only look)', async ({ page }) => {
  test.setTimeout(240_000);
  const problems: string[] = []; let where = '';
  watch(page, problems, () => where);
  await asRoot(page, 'ga_lycee');
  const must: Array<[string, () => Promise<void>]> = [
    ['/absences', async () => { await expect(page.getByLabel('classe')).toBeVisible(); await expect(page.getByRole('button', { name: 'Pointer' })).toBeVisible(); }],
    ['/lessons', async () => { await expect(page.getByRole('button', { name: 'Publier' })).toBeVisible(); }],
    ['/grades', async () => { await expect(page.getByLabel('classe')).toBeVisible(); }],
    ['/oaa', async () => { await expect(page.getByLabel('classe')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Pénalités proposées' })).toBeVisible(); }],
    ['/messages', async () => { await expect(page.getByRole('button', { name: 'Créer' })).toBeVisible(); }],
    ['/orientation', async () => { await expect(page.getByRole('button', { name: 'Ajouter' })).toBeVisible(); }],
    ['/payments', async () => { await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); }],
  ];
  for (const [href, check] of must) {
    where = href;
    await page.goto(href); await page.waitForLoadState('networkidle');
    try { await check(); } catch (e) { problems.push(`${href}: ${String((e as Error).message).split('\n')[0]}`); }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('root switches a disabled module on and then uses it; before that the page explains what to do', async ({ page }) => {
  test.setTimeout(240_000);
  const token = rootToken(); const H = { authorization: `Bearer ${token}`, 'x-tenant': 'ga_college' };
  const API = 'http://localhost:3000';
  const names: string[] = ((await (await page.request.get(`${API}/modules`, { headers: H })).json()).modules ?? []).map((m: any) => m.name);
  const wanted = names.filter((n) => /ministry|public-api|marketplace/.test(n));
  expect(wanted.length, 'ministry, public API and marketplace modules exist').toBeGreaterThanOrEqual(3);
  for (const n of wanted) await page.request.post(`${API}/modules/${n}/disable`, { headers: H, data: {} });

  await asRoot(page, 'ga_college');
  await page.goto('/ministry'); await page.waitForLoadState('networkidle');
  await expect(page.getByRole('region', { name: 'module non activé' })).toContainText('Paramètres');

  for (const n of wanted) expect((await page.request.post(`${API}/modules/${n}/enable`, { headers: H, data: {} })).status()).toBeLessThan(300);
  for (const [href, ok] of [['/ministry', 'Préparer'], ['/integrations', ''], ['/marketplace', '']] as const) {
    await page.goto(href); await page.waitForLoadState('networkidle');
    await expect(page.getByRole('region', { name: 'module non activé' })).toHaveCount(0);
    if (ok) await expect(page.getByRole('button', { name: ok })).toBeVisible();
  }
});
