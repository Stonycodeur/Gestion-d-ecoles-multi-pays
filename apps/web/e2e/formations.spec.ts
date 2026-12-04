import { expect, test, type Page } from '@playwright/test';

async function loginAs(page: Page, school: string, role: string) {
  await page.goto('/login');
  await page.getByRole('textbox').first().fill(school);
  await page.locator('select').selectOption(role);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

test('a university admin publishes a programme, a visitor sees it on the public site and asks for information', async ({ page }) => {
  const code = `E2E${Date.now().toString().slice(-8)}`;
  const title = `Licence ${code}`;
  await loginAs(page, 'ga_universite', 'admin');
  await page.goto('/formations');
  const form = page.getByRole('form', { name: 'Formation' });
  await form.getByLabel('Code').fill(code);
  await form.getByLabel('Intitulé').fill(title);
  await form.getByLabel('Places').fill('3');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toContainText('Formation enregistrée');
  await expect(page.getByRole('listitem').filter({ hasText: code })).toBeVisible();

  // public site, no sign-in: a fresh context has no session
  const visitor = await page.context().browser()!.newContext();
  const pub = await visitor.newPage();
  await pub.goto('/ecole/ga_universite/programs');
  const item = pub.getByRole('listitem').filter({ hasText: code });
  await expect(item).toContainText('3 place(s) restante(s)');
  await item.getByRole('button', { name: 'Demander des informations' }).click();
  await item.getByLabel('Nom').fill('Visiteur E2E');
  await item.getByLabel('E-mail').fill('visiteur@example.org');
  await item.getByRole('checkbox').check();
  await item.getByRole('button', { name: 'Envoyer' }).click();
  await expect(item.getByRole('status')).toContainText('envoyée');
  await visitor.close();

  // the request reaches the staff and can be handled once
  await page.reload();
  const req = page.getByRole('listitem').filter({ hasText: 'Visiteur E2E' });
  await expect(req).toBeVisible();
  await req.getByRole('button', { name: 'Traitée' }).click();
  await expect(page.getByRole('status')).toContainText('Demande traitée');
  await expect(page.getByRole('listitem').filter({ hasText: 'Visiteur E2E' })).toHaveCount(0);
});

test('the public site refuses an information request without consent', async ({ page }) => {
  const r = await page.request.post('http://localhost:3000/public/ga_universite/info-request', { data: { name: 'X', email: 'x@example.org', consent: false } });
  expect(r.status()).toBe(400);
});
