import { expect, test, type Page } from '@playwright/test';

/**
 * Every role opens every page its own menu offers, in several schools (one per level).
 * The menu is read from the screen, so the test checks exactly what a real person would click.
 * A page fails when it throws, logs a console error, shows the error screen, sends the person back to the login, or stays blank.
 */
const ROLES = ['admin', 'head', 'teacher', 'education_assistant', 'accountant', 'student', 'guardian'];
const SCHOOLS: Array<[string, string[]]> = [
  ['ga_lycee', ROLES],
  ['ga_primaire', ['admin', 'teacher', 'guardian']],
  ['ga_college', ['head', 'student']],
  ['ga_universite', ['admin', 'student', 'teacher']],
];
const ERROR_TEXT = /Application error|Something went wrong|Une erreur est survenue|Unhandled Runtime Error|This page could not be found|Internal Server Error/i;
/** 501 = account administration without the Supabase functions (local CI database). Browser noise that is not an application fault (no push service, blocked media autoplay, offline favicon...). */
const IGNORED = /favicon|ServiceWorker|service worker|Failed to load resource: the server responded with a status of (401|403|404|501)|net::ERR_|DevTools|Download the React DevTools/i;

async function login(page: Page, school: string, role: string) {
  await page.goto('/login');
  await page.getByRole('textbox').first().fill(school);
  await page.locator('select').selectOption(role);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function menuLinks(page: Page): Promise<string[]> {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const links = await page.locator('nav[aria-label] a[href^="/"]').evaluateAll((els) => els.map((a) => (a as HTMLAnchorElement).getAttribute('href') as string));
  return [...new Set(links)].filter((h) => h !== '/' && !h.startsWith('/login'));
}

for (const [school, roles] of SCHOOLS) {
  for (const role of roles) {
    test(`${school} / ${role}: every menu page opens`, async ({ page }) => {
      test.setTimeout(240_000);
      const problems: string[] = [];
      let where = '';
      page.on('pageerror', (e) => problems.push(`${where}: uncaught ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error' && !IGNORED.test(m.text())) problems.push(`${where}: console ${m.text().slice(0, 200)}`); });

      page.on('response', async (r) => {
        if (r.status() === 400) problems.push(`${where}: 400 ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')} ${(await r.text().catch(() => '')).slice(0, 160)}`);
      });

      await login(page, school, role);
      const links = await menuLinks(page);
      expect(links.length, `${school}/${role} sees no menu entry`).toBeGreaterThan(0);

      for (const href of links) {
        where = href;
        await page.goto(href);
        await page.waitForLoadState('networkidle');
        if (new URL(page.url()).pathname.startsWith('/login')) problems.push(`${href}: sent back to the login`);
        const body = (await page.locator('body').innerText()).trim();
        if (ERROR_TEXT.test(body)) problems.push(`${href}: error screen`);
        if (body.length < 20) problems.push(`${href}: blank page`);
        if ((await page.locator('main, [role=main]').count()) === 0) problems.push(`${href}: no main landmark`);
      }
      expect(problems, `${school}/${role} (${links.length} pages)\n${problems.join('\n')}`).toEqual([]);
    });
  }
}
