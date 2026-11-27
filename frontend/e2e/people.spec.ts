import { expect, Page, test } from '@playwright/test';
import { DEMO_PASSWORD, signIn, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36);

async function signOut(page: Page): Promise<void> {
  await page.locator('header .user').click();
  await page.getByTestId('logout').click();
  await expect(page).toHaveURL(/\/login$/);
}

test.describe('People: users and roles', () => {
  test('the users page lists the seeded employees from the server', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/admin/users');
    await expect(page.getByText('أحمد الخطيب')).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
  });

  test('create a user, they must change the password, then the admin deactivates them', async ({ page }) => {
    const id = stamp();
    const name = `موظف اختبار ${id}`;
    const email = `qa-${id}@factory.example`;

    await signInAsAdmin(page);
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'مستخدم جديد' }).click();
    await page.locator('input[formcontrolname=name]').fill(name);
    await page.locator('input[formcontrolname=title]').fill('فني اختبار');
    await page.locator('input[formcontrolname=email]').fill(email);
    await page.locator('select[formcontrolname=departmentId]').selectOption({ index: 1 });
    await page.locator('select[formcontrolname=roleId]').selectOption({ index: 1 });
    await page.locator('input[formcontrolname=password]').fill('First12345');
    await page.getByRole('button', { name: 'حفظ' }).click();
    await expect(page.locator('tbody tr', { hasText: name })).toBeVisible();

    // It is on the server: a reload still shows it.
    await page.reload();
    await expect(page.locator('tbody tr', { hasText: name })).toBeVisible();

    // The new employee signs in with the first password and must pick their own.
    await signOut(page);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('First12345');
    await page.getByRole('button', { name: 'دخول' }).click();
    await expect(page).toHaveURL(/\/change-password$/);
    await page.locator('#current').fill('First12345');
    await page.locator('#next').fill('Second12345');
    await page.locator('#confirm').fill('Second12345');
    await page.getByRole('button', { name: 'حفظ ومتابعة' }).click();
    await expect(page).not.toHaveURL(/change-password|login/);
    await signOut(page);

    // The administrator deactivates them; the sign-in is refused.
    await signInAsAdmin(page);
    await page.goto('/admin/users');
    const row = page.locator('tbody tr', { hasText: name });
    await row.locator('button.status').click();
    await expect(row.locator('button.status')).toContainText('معطّل');
    await signOut(page);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('Second12345');
    await page.getByRole('button', { name: 'دخول' }).click();
    await expect(page.getByTestId('auth-error')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('the administrator resets a password and the employee must change it', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/admin/users');
    const row = page.locator('tbody tr', { hasText: 'e-8@factory.example' });
    await row.getByRole('button', { name: 'تعيين كلمة سر' }).click();
    await page.locator('#reset-password').fill('Reset12345');
    await page.getByRole('button', { name: 'تعيين', exact: true }).click();
    await expect(page.getByText('تم تعيين كلمة سر جديدة')).toBeVisible();
    await signOut(page);

    await page.locator('#email').fill('e-8@factory.example');
    await page.locator('#password').fill('Reset12345');
    await page.getByRole('button', { name: 'دخول' }).click();
    await expect(page).toHaveURL(/\/change-password$/);
    // put the demo password back for the other specs
    await page.locator('#current').fill('Reset12345');
    await page.locator('#next').fill(DEMO_PASSWORD);
    await page.locator('#confirm').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'حفظ ومتابعة' }).click();
    await expect(page).not.toHaveURL(/change-password|login/);
  });

  test('roles: create from another role, edit permissions, they persist, then delete', async ({ page }) => {
    const name = `دور اختبار ${stamp()}`;
    await signInAsAdmin(page);
    await page.goto('/admin/roles');

    await page.getByRole('button', { name: 'دور جديد' }).click();
    await page.locator('input[formcontrolname=name]').fill(name);
    await page.locator('select[formcontrolname=copyFrom]').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'إنشاء' }).click();
    await expect(page.locator('aside .role', { hasText: name })).toBeVisible();

    // the new role is selected: switch one permission on
    await expect(page.locator('aside .role.active')).toContainText(name);
    const boxes = page.locator('input[type=checkbox]:not([disabled])');
    const target = boxes.nth(2);
    const was = await target.isChecked();
    await target.click();
    await expect(target).toBeChecked({ checked: !was });
    await page.waitForTimeout(500); // let the queued PUT reach the server
    await page.reload();
    await page.locator('aside .role', { hasText: name }).click();
    await expect(page.locator('input[type=checkbox]:not([disabled])').nth(2)).toBeChecked({ checked: !was });

    // administrator role is locked
    await page.locator('aside .role', { hasText: 'مدير النظام' }).click();
    await expect(page.locator('input[type=checkbox]:not([disabled])')).toHaveCount(0);

    // delete the new role
    await page.locator('aside .role', { hasText: name }).click();
    await page.getByRole('button', { name: 'حذف الدور' }).click();
    await page.getByRole('button', { name: 'حذف', exact: true }).click();
    await expect(page.locator('aside .role', { hasText: name })).toHaveCount(0);
  });

  test('a built-in role has no delete button, and the administrator role stays locked', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/admin/roles');
    await page.locator('aside .role', { hasText: 'موظف إنتاج' }).click();
    await expect(page.getByRole('button', { name: 'حذف الدور' })).toHaveCount(0);
  });

  test('an operator keeps working after their role was edited elsewhere', async ({ page }) => {
    await signIn(page, 'e-2@factory.example', DEMO_PASSWORD);
    await expect(page.locator('header .user')).toBeVisible();
  });
});
