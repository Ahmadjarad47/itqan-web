import { expect, test } from '@playwright/test';
import { adminApi, API, DEMO_PASSWORD, signIn, signInAsAdmin } from './support';

test.describe('Sign-in and session', () => {
  test('an anonymous visitor is sent to the login page', async ({ page }) => {
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  });

  test('a wrong password shows the server message and stays on the page', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill('admin@factory.example');
    await page.locator('#password').fill('not-the-password');
    await page.getByRole('button', { name: 'دخول' }).click();
    await expect(page.getByTestId('auth-error')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('empty fields are caught before any request', async ({ page }) => {
    await page.goto('/login');
    const requests: string[] = [];
    page.on('request', (r) => r.url().includes('/api/') && requests.push(r.url()));
    await page.getByRole('button', { name: 'دخول' }).click();
    await expect(page.getByTestId('auth-error')).toContainText('أدخل');
    expect(requests).toEqual([]);
  });

  test('the administrator signs in, sees their name and signs out', async ({ page }) => {
    await signInAsAdmin(page);
    await expect(page.locator('header .user')).toBeVisible();
    await page.locator('header .user').click();
    await page.getByTestId('logout').click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a reload keeps the session through the renewal cookie', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/projects');
    await page.reload();
    await expect(page).toHaveURL(/\/projects/);
    await expect(page.locator('header .user')).toBeVisible();
  });

  test('a signed-in employee opening /login goes to the app', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/login');
    await expect(page).not.toHaveURL(/\/login/);
  });

  test('an operator cannot open the admin screens', async ({ page }) => {
    await signIn(page, 'e-1@factory.example', DEMO_PASSWORD);
    await page.goto('/admin/roles');
    await expect(page).toHaveURL(/\/forbidden$/);
    await expect(page.getByRole('heading', { name: 'لا تملك صلاحية الوصول' })).toBeVisible();
  });

  test('the menu shows only what the role allows', async ({ page }) => {
    await signIn(page, 'e-1@factory.example', DEMO_PASSWORD);
    await expect(page.locator('a[href="/admin/roles"]')).toHaveCount(0);
    await expect(page.locator('a[href="/admin/users"]')).toHaveCount(0);
  });

  test('a reset password forces a change before the app opens', async ({ page }) => {
    const { api } = await adminApi();
    const list = await (await api.get(`${API}/employees?q=e-9@factory.example`)).json();
    const employee = list.items.find((e: { email: string }) => e.email === 'e-9@factory.example');
    expect(employee, 'demo employee e-9').toBeTruthy();
    const reset = await api.post(`${API}/employees/${employee.id}/reset-password`, { data: { newPassword: 'Reset12345' } });
    expect(reset.status()).toBeLessThan(300);

    await page.goto('/login');
    await page.locator('#email').fill('e-9@factory.example');
    await page.locator('#password').fill('Reset12345');
    await page.getByRole('button', { name: 'دخول' }).click();
    await expect(page).toHaveURL(/\/change-password$/);

    // The app stays closed until the password is changed.
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/change-password$/);

    await page.locator('#current').fill('Reset12345');
    await page.locator('#next').fill('Changed12345');
    await page.locator('#confirm').fill('Different12345');
    await page.getByRole('button', { name: 'حفظ ومتابعة' }).click();
    await expect(page.getByTestId('auth-error')).toContainText('لا يطابق');

    await page.locator('#confirm').fill('Changed12345');
    await page.getByRole('button', { name: 'حفظ ومتابعة' }).click();
    await expect(page).not.toHaveURL(/change-password|login/);

    // restore the demo password for the other specs
    const back = await api.post(`${API}/employees/${employee.id}/reset-password`, { data: { newPassword: DEMO_PASSWORD } });
    expect(back.status()).toBeLessThan(300);
  });
});
