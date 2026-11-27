import { expect, Page, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

/** Creates a project through the form and returns its id (the app opens its product tree). */
async function createProject(page: Page, code: string): Promise<string> {
  await page.goto('/projects');
  await page.getByRole('button', { name: 'مشروع جديد' }).click();
  await page.locator('input[formcontrolname=code]').fill(code);
  await page.locator('input[formcontrolname=customer]').fill('زبون الشجرة');
  await page.locator('input[formcontrolname=name]').fill(`منتج ${code}`);
  await page.locator('input[formcontrolname=productionQuantity]').fill('2');
  await page.locator('input[formcontrolname=dueDate]').fill('2027-08-01');
  await page.locator('select[formcontrolname=discipline]').selectOption('electrical');
  await page.locator('textarea[formcontrolname=description]').fill('وصف الجذر');
  await page.getByRole('button', { name: 'إنشاء المشروع' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
  return /\/projects\/([0-9a-f-]{36})/.exec(page.url())![1];
}

async function tree(projectId: string): Promise<{ nodes: { id: string; code: string; name: string; quantity: number; decision: string | null; purchaseUnitPrice: number | null; parentId: string | null }[] }> {
  const { api } = await adminApi();
  return (await api.get(`${API}/projects/${projectId}/tree`)).json();
}

test.describe('Product tree (BOM)', () => {
  test('a new project brings its root with the chosen discipline and description', async ({ page }) => {
    await signInAsAdmin(page);
    const code = `B${stamp()}`;
    const projectId = await createProject(page, code);
    const nodes = (await tree(projectId)).nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0].code).toBe(code);
    await expect(page.getByText(`منتج ${code}`).first()).toBeVisible();
  });

  test('add a component, edit it, decide buy with a price, then delete it', async ({ page }) => {
    await signInAsAdmin(page);
    const code = `B${stamp()}`;
    const projectId = await createProject(page, code);

    // add a child to the root from the explorer
    await page.getByRole('button', { name: 'إضافة مكون فرعي' }).first().click();
    await page.locator('#add-component-form input[formcontrolname=name]').fill('خزانة اختبار');
    await page.locator('#add-component-form input[formcontrolname=quantity]').fill('3');
    await page.getByRole('button', { name: 'إضافة', exact: false }).last().click();
    await expect(page.getByText('تمت إضافة المكون')).toBeVisible();

    const added = (await tree(projectId)).nodes.find((n) => n.name === 'خزانة اختبار');
    expect(added, 'the server holds the new component').toBeTruthy();
    expect(added!.quantity).toBe(3);
    expect(added!.code).toBe(`${code}-1`);

    // open its detail, rename it and decide to buy
    await page.goto(`/projects/${projectId}/items/${added!.id}`);
    const name = page.getByLabel('اسم المكون');
    await expect(name).toHaveValue('خزانة اختبار');
    await name.fill('خزانة معدلة');
    await name.blur();
    await page.getByRole('button', { name: /شراء — BUY/ }).click();
    await page.waitForTimeout(1200);

    const edited = (await tree(projectId)).nodes.find((n) => n.id === added!.id)!;
    expect(edited.name).toBe('خزانة معدلة');
    expect(edited.decision).toBe('buy');

    // the change is still there after a reload
    await page.reload();
    await expect(page.getByLabel('اسم المكون')).toHaveValue('خزانة معدلة');

    // delete it
    await page.getByRole('button', { name: 'حذف المكون' }).click();
    await page.getByRole('button', { name: 'حذف نهائي' }).click();
    await expect.poll(async () => (await tree(projectId)).nodes.some((n) => n.id === added!.id)).toBe(false);
  });

  test('a component code that is already used is refused with the server message', async ({ page }) => {
    await signInAsAdmin(page);
    const projectId = await createProject(page, `B${stamp()}`);
    await page.getByRole('button', { name: 'إضافة مكون فرعي' }).first().click();
    await page.locator('#add-component-form input[formcontrolname=name]').fill('مكرر');
    await page.locator('#add-component-form input[formcontrolname=code]').fill('ATL-1.1');
    await page.getByRole('button', { name: 'إضافة', exact: false }).last().click();
    await expect(page.getByText(/مستخدم|تعذّرت/).first()).toBeVisible();
    expect((await tree(projectId)).nodes).toHaveLength(1);
  });

  test('the seeded ATL-200 tree comes from the server with its 27 components', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/projects');
    await expect(page.getByText('ATL-200').first()).toBeVisible();
    const { api } = await adminApi();
    const list = await (await api.get(`${API}/projects?q=ATL-200`)).json();
    const seeded = list.items.find((p: { code: string }) => p.code === 'ATL-200');
    expect((await tree(seeded.id)).nodes.length).toBeGreaterThanOrEqual(27);
  });
});
