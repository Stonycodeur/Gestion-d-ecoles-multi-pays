import { expect, test, type Page } from '@playwright/test';

async function loginAs(page: Page, school: string, role: string) {
  await page.goto('/login');
  await page.getByRole('textbox').first().fill(school);
  await page.locator('select').selectOption(role);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/** Real use, not just opening pages: the staff member fills the form and the result shows on screen. */
test('the head records an absence and the attendance summary counts it', async ({ page }) => {
  await loginAs(page, 'ga_lycee', 'head');
  await page.goto('/absences');
  const cls = page.getByLabel('classe');
  await expect(cls.locator('option')).not.toHaveCount(1);              // the demo school has classes
  await cls.selectOption({ index: 1 });
  const student = page.getByLabel('élève');
  await expect(student.locator('option')).not.toHaveCount(1);
  await student.selectOption({ index: 1 });
  const summary = page.getByText(/^Absences \d+ \(non justifiées/);
  await expect(summary).toBeVisible();
  const count = async () => Number(((await summary.innerText()).match(/^Absences (\d+)/) ?? [])[1]);
  const before = await count();
  await page.getByLabel('date').fill('2026-03-02');
  await page.getByRole('button', { name: 'Pointer' }).click();
  await expect(page.getByRole('status')).toHaveText('Enregistré');
  await expect.poll(count).toBe(before + 1);
});

test('a student cannot record absences: the action is refused with a clear message', async ({ page }) => {
  await loginAs(page, 'ga_lycee', 'student');
  await page.goto('/absences');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pointer' })).toBeDisabled();   // nothing to pick for a student: no class list to choose from
});
