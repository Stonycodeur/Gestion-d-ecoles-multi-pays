import { expect, test } from '@playwright/test';

/** A person arranges their own home page: favourites, hidden blocks, block order; the choice follows the account. */
test('favourites and hidden blocks are kept after a reload', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('textbox').first().fill('ga_lycee');
  await page.locator('select').selectOption('teacher');
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/');

  await page.getByRole('button', { name: /Personnaliser l.accueil|Customize home/ }).click();
  await page.getByRole('button', { name: /Rétablir l.accueil|Reset home/ }).click();

  await page.getByRole('button', { name: /^(Ajouter|Add) .*(Notes|Grades).*(favoris|favourites)/ }).first().click();
  await expect(page.getByRole('region', { name: /Mes favoris|My favourites/ })).toBeVisible();

  const first = page.locator('#home-edit input[type=checkbox]').nth(2);          // a page group
  const label = (await first.locator('xpath=ancestor::label').innerText()).trim();
  await first.uncheck();
  await expect(page.getByRole('region', { name: label })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('region', { name: /Mes favoris|My favourites/ })).toBeVisible();
  await expect(page.getByRole('region', { name: label })).toHaveCount(0);

  // clean up so other tests see the default home
  await page.getByRole('button', { name: /Personnaliser l.accueil|Customize home/ }).click();
  await page.getByRole('button', { name: /Rétablir l.accueil|Reset home/ }).click();
  await expect(page.getByRole('region', { name: /Mes favoris|My favourites/ })).toHaveCount(0);
});
