import { expect, test } from '@playwright/test';

/**
 * The first start of a real (not demo) installation, in every browser: the administrator signs in with the password from the
 * server's settings, must choose their own, and the session survives a reload. Run it against a deployment:
 *   E2E_FIRST_RUN=1 E2E_ADMIN_PASSWORD=... E2E_NEW_PASSWORD=... E2E_BASE_URL=https://host npx playwright test first-run.spec.ts
 * (the sign-in limit is 10 a minute, so run one browser at a time: --project=firefox).
 */
const email = process.env['E2E_ADMIN_EMAIL'] ?? 'admin@factory.example';
const current = process.env['E2E_ADMIN_PASSWORD'] ?? '';
const next = process.env['E2E_NEW_PASSWORD'] ?? '';

test.skip(!process.env['E2E_FIRST_RUN'], 'only against a deployment (E2E_FIRST_RUN=1)');

test('the administrator signs in, chooses a password when asked, and keeps the session after a reload', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(current);
  await page.getByRole('button', { name: 'دخول' }).click();
  await expect(page).not.toHaveURL(/\/login/);

  if (page.url().includes('/change-password')) {
    await page.locator('#current').fill(current);
    await page.locator('#next').fill(next);
    await page.locator('#confirm').fill(next);
    await page.getByRole('button', { name: 'حفظ ومتابعة' }).click();
    await expect(page).not.toHaveURL(/change-password|login/);
  }

  await expect(page.locator('header .user')).toBeVisible();
  await page.reload();
  await expect(page.locator('header .user')).toBeVisible();
  await page.goto('/admin/users');
  await expect(page.getByRole('button', { name: 'مستخدم جديد' })).toBeVisible();

  await page.locator('header .user').click();
  await page.getByTestId('logout').click();
  await expect(page).toHaveURL(/\/login$/);
});
