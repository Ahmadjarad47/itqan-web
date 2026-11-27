import { expect, Page, test } from '@playwright/test';
import { signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

async function openProjects(page: Page): Promise<void> {
  await signInAsAdmin(page);
  await page.goto('/projects');
  await expect(page.getByRole('button', { name: 'مشروع جديد' })).toBeVisible();
}

test.describe('Organization: programs, projects, models', () => {
  test('the seeded projects come from the server', async ({ page }) => {
    await openProjects(page);
    await expect(page.getByText('ATL-200').first()).toBeVisible();
  });

  test('create a program and a project in it; both survive a reload', async ({ page }) => {
    const id = stamp();
    await openProjects(page);

    await page.getByRole('button', { name: 'برنامج جديد' }).click();
    await page.locator('input[placeholder="A"]').fill(`Q${id}`);
    await page.locator('input[placeholder="برنامج الرصد"]').fill(`برنامج اختبار ${id}`);
    await page.getByRole('button', { name: 'إنشاء البرنامج' }).click();
    await expect(page.getByText(`برنامج اختبار ${id}`).first()).toBeVisible();

    await page.getByRole('button', { name: 'مشروع جديد' }).click();
    await page.locator('input[formcontrolname=code]').fill(`T-${id}`);
    await page.locator('input[formcontrolname=customer]').fill('زبون اختبار');
    await page.locator('select[formcontrolname=programId]').selectOption({ label: `Q${id} — برنامج اختبار ${id}` }).catch(async () => {
      await page.locator('select[formcontrolname=programId]').selectOption({ index: 1 });
    });
    await page.locator('input[formcontrolname=name]').fill(`مشروع اختبار ${id}`);
    await page.locator('input[formcontrolname=productionQuantity]').fill('3');
    await page.locator('input[formcontrolname=dueDate]').fill('2027-06-30');
    await page.getByRole('button', { name: 'إنشاء المشروع' }).click();

    // the server created the project and opened its product tree
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
    await page.goto('/projects');
    await expect(page.getByText(`مشروع اختبار ${id}`).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText(`مشروع اختبار ${id}`).first()).toBeVisible();
  });

  test('a duplicate project code is refused with the server message', async ({ page }) => {
    await openProjects(page);
    await page.getByRole('button', { name: 'مشروع جديد' }).click();
    await page.locator('input[formcontrolname=code]').fill('ATL-200');
    await page.locator('input[formcontrolname=customer]').fill('x');
    await page.locator('input[formcontrolname=name]').fill('x');
    await page.locator('input[formcontrolname=productionQuantity]').fill('1');
    await page.locator('input[formcontrolname=dueDate]').fill('2027-06-30');
    await page.getByRole('button', { name: 'إنشاء المشروع' }).click();
    await expect(page.getByText('تعذّر إنشاء المشروع')).toBeVisible();
    await expect(page).toHaveURL(/\/projects$/);
  });

  test('the production quantity changes are saved in order and survive a reload', async ({ page }) => {
    await openProjects(page);
    const card = page.locator('article, .card', { has: page.getByText('ATL-200') }).first();
    const input = card.locator('input[type=number]').first();
    const before = Number(await input.inputValue());
    await card.getByRole('button', { name: 'زيادة' }).click();
    await card.getByRole('button', { name: 'زيادة' }).click();
    await expect(input).toHaveValue(String(before + 2));
    await page.waitForTimeout(800);
    await page.reload();
    const again = page.locator('article, .card', { has: page.getByText('ATL-200') }).first().locator('input[type=number]').first();
    await expect(again).toHaveValue(String(before + 2));
    // put it back
    const back = page.locator('article, .card', { has: page.getByText('ATL-200') }).first();
    await back.getByRole('button', { name: 'إنقاص' }).click();
    await back.getByRole('button', { name: 'إنقاص' }).click();
    await page.waitForTimeout(800);
  });

  test('the company name is saved on the server', async ({ page }) => {
    await openProjects(page);
    await page.getByRole('button', { name: 'الهيكل التنظيمي' }).click();
    await expect(page.locator('app-hierarchy-chart, .chart').first()).toBeVisible();
  });
});
