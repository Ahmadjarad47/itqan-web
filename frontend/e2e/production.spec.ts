import { expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

interface Operation {
  id: string;
  sequence: number;
  name: string;
  completed: boolean;
  qcStatus: string;
  progressPercent: number;
}

async function operationsOf(nodeId: string): Promise<Operation[]> {
  const { api } = await adminApi();
  return (await (await api.get(`${API}/nodes/${nodeId}/operations`)).json()).operations;
}

/** A project whose root is a make component, made through the API so the test starts at the routing screen. */
async function makeComponent(): Promise<{ projectId: string; nodeId: string }> {
  const { api } = await adminApi();
  const created = await (
    await api.post(`${API}/projects`, {
      data: { code: `P${stamp()}`, name: 'منتج المسار', customer: 'x', programId: null, productionQuantity: 3, dueDate: '2027-09-01', discipline: 'mechanical', description: '' },
    })
  ).json();
  return { projectId: created.id, nodeId: created.rootNodeId };
}

test.describe('Production: routing operations', () => {
  test('add, rename, complete and pass quality on an operation; each step is on the server', async ({ page }) => {
    const { nodeId } = await makeComponent();
    await signInAsAdmin(page);
    await page.goto(`/production/routing/${nodeId}`);

    await page.getByRole('button', { name: 'إضافة أول عملية' }).click();
    const form = page.locator('app-operation-form');
    await expect(form).toBeVisible();
    await expect.poll(async () => (await operationsOf(nodeId)).length).toBe(1);
    expect((await operationsOf(nodeId))[0].sequence).toBe(10);

    await form.locator('input.input').nth(1).fill('قص الصفائح');
    await form.locator('input.input').nth(1).blur();
    await expect.poll(async () => (await operationsOf(nodeId))[0].name).toBe('قص الصفائح');

    await form.getByLabel('تم تنفيذ العملية').check();
    await expect.poll(async () => (await operationsOf(nodeId))[0].completed).toBe(true);

    await form.getByRole('button', { name: 'قبول' }).click();
    await expect.poll(async () => (await operationsOf(nodeId))[0].qcStatus).toBe('passed');
  });

  test('a second operation gets the next sequence, and a duplicate sequence is refused', async ({ page }) => {
    const { nodeId } = await makeComponent();
    await signInAsAdmin(page);
    await page.goto(`/production/routing/${nodeId}`);
    await page.getByRole('button', { name: 'إضافة أول عملية' }).click();
    await expect.poll(async () => (await operationsOf(nodeId)).length).toBe(1);
    await page.getByRole('button', { name: 'تم' }).click();
    await page.getByRole('button', { name: 'إضافة عملية' }).click();
    await expect.poll(async () => (await operationsOf(nodeId)).length).toBe(2);
    expect((await operationsOf(nodeId)).map((o) => o.sequence)).toEqual([10, 20]);

    // give the second operation the first one's sequence: the server answers 409 and the screen goes back
    const form = page.locator('app-operation-form');
    await form.locator('input.input').first().fill('10');
    await form.locator('input.input').first().blur();
    await expect(page.getByText('تعذّر حفظ التغيير')).toBeVisible();
    expect((await operationsOf(nodeId)).map((o) => o.sequence)).toEqual([10, 20]);
  });

  test('rejecting quality sends the route back and reopens the later operations', async ({ page }) => {
    const { nodeId } = await makeComponent();
    const { api } = await adminApi();
    const first = await (await api.post(`${API}/nodes/${nodeId}/operations`, { data: {} })).json();
    const second = await (await api.post(`${API}/nodes/${nodeId}/operations`, { data: {} })).json();
    expect([first.sequence, second.sequence]).toEqual([10, 20]);
    await api.put(`${API}/operations/${second.id}/completion`, { data: { completed: true }, headers: { 'If-Match': `"${second.version}"` } });

    await signInAsAdmin(page);
    await page.goto(`/production/routing/${nodeId}`);
    await page.locator('button[aria-label="تحرير"]').nth(1).click();
    const qc = page.locator('app-operation-form');
    await qc.getByRole('button', { name: 'رفض وإرجاع' }).click();
    await expect(page.getByText('اكتب ملاحظة الفحص')).toBeVisible(); // the reason is required
    await qc.getByPlaceholder('ملاحظة الفحص').fill('انحراف في الأبعاد');
    await qc.getByPlaceholder('ملاحظة الفحص').blur();
    await qc.getByRole('button', { name: 'رفض وإرجاع' }).click();
    await expect.poll(async () => (await operationsOf(nodeId)).find((o) => o.id === second.id)!.qcStatus).toBe('rejected');
    expect((await operationsOf(nodeId)).find((o) => o.id === second.id)!.completed).toBe(false);
  });

  test('delete an operation', async ({ page }) => {
    const { nodeId } = await makeComponent();
    const { api } = await adminApi();
    await api.post(`${API}/nodes/${nodeId}/operations`, { data: {} });
    await signInAsAdmin(page);
    await page.goto(`/production/routing/${nodeId}`);
    await page.locator('button[aria-label="حذف"]').first().click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(async () => (await operationsOf(nodeId)).length).toBe(0);
  });

  test('the seeded routes load from the server for a production manager', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/production/pool');
    await expect(page.locator('tbody tr, .pool-card, article').first()).toBeVisible();
  });
});
