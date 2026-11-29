import { expect, test } from '@playwright/test';
import { adminApi, API, API_ORIGIN, DEMO_PASSWORD, signIn, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

test.describe('Live updates', () => {
  test('a supplier added by someone else appears on an open screen, and disappears when deleted', async ({ page }) => {
    const name = `مورد حي ${stamp()}`;
    const { api } = await adminApi();
    await signInAsAdmin(page);
    await page.goto('/procurement/suppliers');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);

    const created = await (await api.post(`${API}/suppliers`, { data: { name, category: 'معادن وصاج', rating: 3, contactPerson: '', phone: '', email: '', city: 'دمشق' } })).json();
    await expect(page.locator('tbody tr', { hasText: name })).toBeVisible({ timeout: 10_000 });

    await api.delete(`${API}/suppliers/${created.id}`, { headers: { 'If-Match': `"${created.version}"` } });
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0, { timeout: 10_000 });
  });

  test('a change made by someone else updates the card on screen', async ({ page }) => {
    const { api } = await adminApi();
    const id = stamp();
    const warehouse = await (await api.post(`${API}/warehouses`, { data: { code: `LV-${id}`, name: `مستودع ${id}`, address: '', phones: '', managerId: null, parentId: null } })).json();
    const card = await (
      await api.post(`${API}/materials`, {
        data: { name: `بطاقة حية ${id}`, kind: 'raw', unit: 'kg', minStock: 0, maxStock: 0, categoryId: null, natureId: null, costMethod: 'average', marginType: 'percent', marginValue: 0, notes: '', unitCost: 0, opening: [{ warehouseId: warehouse.id, shelfId: null, quantity: 10, unitCost: 2 }], storage: [] },
      })
    ).json();
    await signInAsAdmin(page);
    await page.goto(`/warehouse/items/${card.id}`);
    await expect(page.getByText('الرصيد الحالي').first()).toBeVisible();
    await expect(page.locator('main')).toContainText('10');

    await api.post(`${API}/stock/receipts`, { data: { materialId: card.id, warehouseId: warehouse.id, shelfId: null, quantity: 15, unitCost: 2, date: '2026-11-27', source: 'other', documentNo: '', reference: 'x' } });
    await expect(page.locator('main')).toContainText('25', { timeout: 10_000 });
  });

  test('a chat message from the manager reaches the assignee while the conversation is open', async ({ page }) => {
    const { api } = await adminApi();
    const worker = (await (await api.get(`${API}/employees?q=e-2@factory.example`)).json()).items[0];
    const title = `محادثة حية ${stamp()}`;
    const task = await (
      await api.post(`${API}/tasks`, { data: { kind: 'custom', title, description: '', departmentId: worker.departmentId, assigneeId: worker.id, startDate: '2026-11-27', endDate: '2026-12-05', notes: '', targetQuantity: 1 } })
    ).json();
    await signIn(page, worker.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    await page.locator('article, .task, li', { hasText: title }).first().locator('.chat-btn').click();
    await api.post(`${API}/tasks/${task.id}/messages`, { data: { text: 'رسالة حية من المدير' } });
    await expect(page.getByText('رسالة حية من المدير')).toBeVisible({ timeout: 10_000 });
  });

  test('models, units and catalog lists changed by someone else appear without a reload', async ({ page }) => {
    const { api } = await adminApi();
    const code = `LV${stamp()}`;
    const project = await (
      await api.post(`${API}/projects`, { data: { code, name: 'موديلات حية', customer: 'x', programId: null, productionQuantity: 1, dueDate: '2027-09-01', discipline: 'mechanical', description: '' } })
    ).json();
    await signInAsAdmin(page);
    await page.goto('/projects');
    const card = page.locator('article, .project-card', { hasText: code }).first();
    await expect(card).toContainText('0 / 0');

    const model = await (await api.post(`${API}/projects/${project.id}/models`, { data: { name: 'موديل حي', description: '' } })).json();
    await expect(card).toContainText('1 / 0', { timeout: 10_000 });
    await api.post(`${API}/models/${model.id}/units`, { data: { count: 2 }, headers: { 'If-Match': `"${model.version}"` } });
    await expect(card).toContainText('1 / 2', { timeout: 10_000 });

    const name = `فئة حية ${stamp()}`;
    await page.goto('/warehouse/items');
    await api.post(`${API}/catalog-options`, { data: { list: 'category', name, code: `LV${Math.floor(Math.random() * 900 + 100)}` } });
    await page.waitForTimeout(1500); // the signal reaches the open page
    await page.getByRole('button', { name: 'القوائم المنسدلة' }).click();
    await expect.poll(async () => (await page.locator('body').innerText()).includes(name), { timeout: 10_000 }).toBe(true);
  });

  test('a sign-in without a live connection still works (the hub refuses an anonymous client)', async ({ request }) => {
    const response = await request.post(`${API_ORIGIN}/hubs/live/negotiate?negotiateVersion=1`);
    expect(response.status()).toBe(401);
  });
});
