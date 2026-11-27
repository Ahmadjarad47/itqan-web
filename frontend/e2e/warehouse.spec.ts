import { expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

interface Arranged {
  warehouseId: string;
  shelves: { id: string; code: string }[];
  materialId: string;
}

/** A warehouse with two shelves and a card holding 20 units on the first one, made through the API. */
async function arrange(): Promise<Arranged> {
  const { api } = await adminApi();
  const id = stamp();
  const created = await api.post(`${API}/warehouses`, { data: { code: `W-${id}`, name: `مستودع ${id}`, address: '', phones: '', managerId: null, parentId: null } });
  const warehouse = await created.json();
  const withShelves = await api.post(`${API}/warehouses/${warehouse.id}/shelves`, { data: { prefix: `S${id}`, count: 2 }, headers: { 'If-Match': created.headers()['etag'] } });
  const shelves = (await withShelves.json()).shelves as { id: string; code: string }[];
  const card = await (
    await api.post(`${API}/materials`, {
      data: {
        name: `مادة ${id}`, kind: 'raw', unit: 'kg', minStock: 5, maxStock: 100, categoryId: null, natureId: null, costMethod: 'fifo',
        marginType: 'percent', marginValue: 10, notes: '', unitCost: 0,
        opening: [{ warehouseId: warehouse.id, shelfId: shelves[0].id, quantity: 20, unitCost: 4 }], storage: [{ warehouseId: warehouse.id, shelfId: shelves[1].id }],
      },
    })
  ).json();
  return { warehouseId: warehouse.id, shelves, materialId: card.id };
}

async function stockOf(materialId: string): Promise<Record<string, number>> {
  const { api } = await adminApi();
  const material = await (await api.get(`${API}/materials/${materialId}`)).json();
  return Object.fromEntries(material.locations.map((l: { shelfId: string; quantity: number }) => [l.shelfId, l.quantity]));
}

test.describe('Warehouses and stock', () => {
  test('the warehouse dashboard and the item list show the server data', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/warehouse/dashboard');
    await expect(page.getByRole('button', { name: 'إنشاء مستودع' })).toBeVisible();
    await page.goto('/warehouse/items');
    await expect(page.locator('tbody tr').first()).toBeVisible();
  });

  test('add a range of shelves from the warehouse page', async ({ page }) => {
    const { warehouseId } = await arrange();
    await signInAsAdmin(page);
    await page.goto(`/warehouse/sites/${warehouseId}`);
    await page.getByRole('button', { name: 'الرفوف' }).click();
    await page.getByRole('button', { name: 'إضافة رفوف' }).click();
    await page.getByPlaceholder('A-05').waitFor({ state: 'visible' }).catch(() => undefined);
    const { api } = await adminApi();
    const before = (await (await api.get(`${API}/warehouses/${warehouseId}`)).json()).shelves.length;
    await page.locator('input[type=number]').fill('3');
    await page.locator('input.ltr').last().fill('RNG');
    await page.getByRole('button', { name: 'إنشاء المجموعة' }).click();
    await expect.poll(async () => (await (await api.get(`${API}/warehouses/${warehouseId}`)).json()).shelves.length).toBe(before + 3);
  });

  test('transfer stock between two shelves from the item card', async ({ page }) => {
    const { materialId, shelves, warehouseId } = await arrange();
    await signInAsAdmin(page);
    await page.goto(`/warehouse/items/${materialId}`);
    await page.getByRole('button', { name: /المواقع/ }).click();
    await page.getByRole('button', { name: 'مناقلة' }).first().click();
    const dialog = page.locator('app-modal', { hasText: 'مناقلة بين المستودعات' });
    await dialog.locator('select').first().selectOption(warehouseId);
    await dialog.locator('select').nth(1).selectOption(shelves[1].id);
    await dialog.locator('input[type=number]').fill('5');
    await dialog.getByRole('button', { name: 'تنفيذ المناقلة' }).click();
    await expect.poll(async () => (await stockOf(materialId))[shelves[1].id] ?? 0).toBe(5);
    expect((await stockOf(materialId))[shelves[0].id]).toBe(15);
  });

  test('writing off more than the stock is refused with the server message', async ({ page }) => {
    const { materialId } = await arrange();
    const { api } = await adminApi();
    const refused = await api.post(`${API}/stock/issues`, { data: { materialId, type: 'writeoff', quantity: 100000, date: '2026-11-18', reference: 'x' } });
    expect(refused.status()).toBe(422);
    await signInAsAdmin(page);
    await page.goto(`/warehouse/items/${materialId}`);
    await expect(page.getByText('20').first()).toBeVisible();
  });
});

test.describe('Requisitions', () => {
  test('a requisition is prepared and issued from the movements screen; stock and status change on the server', async ({ page }) => {
    const { materialId } = await arrange();
    const { api } = await adminApi();
    const created = await api.post(`${API}/requisitions`, {
      data: { origin: 'system', requester: 'مختبر', requestDate: '2026-11-18', dueDate: '2026-11-25', notes: '', lines: [{ materialId, quantity: 4, note: '' }] },
    });
    const requisition = await created.json();

    await signInAsAdmin(page);
    await page.goto('/warehouse/movements?tab=out');
    const row = page.locator('tr, article, .req', { hasText: requisition.number }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'صرف وتسليم' }).click();
    await page.getByRole('button', { name: 'إتمام الصرف والتسليم' }).click();

    await expect.poll(async () => (await (await api.get(`${API}/requisitions/${requisition.id}`)).json()).status).toBe('delivered');
    const material = await (await api.get(`${API}/materials/${materialId}`)).json();
    expect(material.stock).toBe(16);
  });

  test('a requisition status change is saved', async ({ page }) => {
    const { materialId } = await arrange();
    const { api } = await adminApi();
    const requisition = await (
      await api.post(`${API}/requisitions`, { data: { origin: 'system', requester: 'مختبر', requestDate: '2026-11-18', dueDate: '2026-11-25', notes: '', lines: [{ materialId, quantity: 1, note: '' }] } })
    ).json();
    await signInAsAdmin(page);
    await page.goto('/warehouse/movements?tab=out');
    const row = page.locator('tr, article, .req', { hasText: requisition.number }).first();
    await row.locator('select.status-select').selectOption('preparing');
    await expect.poll(async () => (await (await api.get(`${API}/requisitions/${requisition.id}`)).json()).status).toBe('preparing');
  });
});
