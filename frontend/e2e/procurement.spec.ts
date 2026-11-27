import { APIRequestContext, expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

interface Purchase {
  id: string;
  number: string;
  version: number;
  stages: { key: string; done: boolean }[];
  quotes: { id: string }[];
}

async function advance(api: APIRequestContext, id: string, key: string, body: object = { done: true }): Promise<Purchase> {
  const current = await (await api.get(`${API}/purchases/${id}`)).json();
  const response = await api.put(`${API}/purchases/${id}/stages/${key}`, { data: body, headers: { 'If-Match': `"${current.version}"` } });
  expect(response.status(), `stage ${key}`).toBeLessThan(300);
  return response.json();
}

async function supplierOf(api: APIRequestContext): Promise<string> {
  const response = await api.post(`${API}/suppliers`, { data: { name: `مورد ${stamp()}`, category: 'معادن وصاج', rating: 4, contactPerson: 'x', phone: '', email: '', city: 'دمشق' } });
  return (await response.json()).id;
}

test.describe('Suppliers', () => {
  test('create, edit and delete a supplier; every step is on the server', async ({ page }) => {
    const name = `مورد اختبار ${stamp()}`;
    const { api } = await adminApi();
    await signInAsAdmin(page);
    await page.goto('/procurement/suppliers');
    await page.getByRole('button', { name: 'مورد جديد' }).click();
    await page.locator('input[formcontrolname=name]').fill(name);
    await page.locator('input[formcontrolname=city]').fill('حلب');
    await page.getByRole('button', { name: 'حفظ' }).click();
    const found = async () => (await (await api.get(`${API}/suppliers?q=${encodeURIComponent(name)}`)).json()).find((s: { name: string }) => s.name === name);
    await expect.poll(found).toBeTruthy();

    const row = page.locator('tbody tr', { hasText: name });
    await row.getByRole('button', { name: 'تعديل' }).click();
    await page.locator('input[formcontrolname=city]').fill('حمص');
    await page.getByRole('button', { name: 'حفظ' }).click();
    await expect.poll(async () => (await found())?.city).toBe('حمص');

    await row.getByRole('button', { name: 'حذف' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(found).toBeFalsy();
  });
});

test.describe('Purchase requests', () => {
  test('open a standalone request from the list; the server numbers it', async ({ page }) => {
    const title = `شراء اختبار ${stamp()}`;
    const { api } = await adminApi();
    await signInAsAdmin(page);
    await page.goto('/procurement/requests');
    await page.getByRole('button', { name: 'شراء مستقل' }).first().click();
    await page.locator('input[formcontrolname=title]').fill(title);
    await page.locator('input[formcontrolname=quantity]').fill('12');
    await page.getByRole('button', { name: 'فتح السجل' }).click();
    await expect(page).toHaveURL(/\/procurement\/requests\/[0-9a-f-]{36}/);
    const id = /requests\/([0-9a-f-]{36})/.exec(page.url())![1];

    const created = await (await api.get(`${API}/purchases/${id}`)).json();
    expect(created.title).toBe(title);
    expect(created.quantity).toBe(12);
    expect(created.number).toMatch(/^PR-\d{4}-\d{3}$/);
  });

  test('a supply request goes through every stage and the warehouse receipt posts the stock', async () => {
    const { api } = await adminApi();
    const id = stamp();
    const warehouse = await (await api.post(`${API}/warehouses`, { data: { code: `WP-${id}`, name: `مستودع ${id}`, address: '', phones: '', managerId: null, parentId: null } })).json();
    const card = await (
      await api.post(`${API}/materials`, {
        data: { name: `بطاقة ${id}`, kind: 'raw', unit: 'kg', minStock: 0, maxStock: 0, categoryId: null, natureId: null, costMethod: 'average', marginType: 'percent', marginValue: 0, notes: '', unitCost: 0, opening: [], storage: [] },
      })
    ).json();
    const purchase = await (await api.post(`${API}/purchases`, { data: { title: 'توريد اختبار', quantity: 30, unit: 'kg', priority: 'normal', materialId: card.id, warehouseId: warehouse.id } })).json();
    const supplier = await supplierOf(api);
    const created = await (await api.get(`${API}/purchases/${purchase.id}`)).json();
    await api.put(`${API}/purchases/${purchase.id}`, { data: { title: 'توريد اختبار', quantity: 30, unit: 'kg', priority: 'normal', warehouseId: warehouse.id, eta: '2026-12-15', revisedEta: null }, headers: { 'If-Match': `"${created.version}"` } });

    await advance(api, purchase.id, 'technical-info');
    await advance(api, purchase.id, 'market-research', { done: true, startDate: '2026-11-20' });
    let current = await (await api.get(`${API}/purchases/${purchase.id}`)).json();
    await api.post(`${API}/purchases/${purchase.id}/contacts`, { data: { supplierId: supplier, contactedAt: '2026-11-22', channel: 'email', expectedReplyDate: '2026-11-25', note: '' }, headers: { 'If-Match': `"${current.version}"` } });
    await advance(api, purchase.id, 'rfq-sent');
    current = await (await api.get(`${API}/purchases/${purchase.id}`)).json();
    await api.post(`${API}/purchases/${purchase.id}/quotes`, { data: { supplierId: supplier, unitPrice: 8, leadTimeDays: 5, shippingCost: 0, channel: 'email' }, headers: { 'If-Match': `"${current.version}"` } });
    await advance(api, purchase.id, 'options-presented');
    current = await (await api.get(`${API}/purchases/${purchase.id}`)).json();
    await api.post(`${API}/purchases/${purchase.id}/quotes/${current.quotes[0].id}/choose`, { headers: { 'If-Match': `"${current.version}"` } });
    for (const key of ['mcdm-decision', 'po-created', 'lead-time', 'delivered']) await advance(api, purchase.id, key);
    current = await (await api.get(`${API}/purchases/${purchase.id}`)).json();
    await api.put(`${API}/purchases/${purchase.id}/quality`, { data: { result: 'passed' }, headers: { 'If-Match': `"${current.version}"` } });
    await advance(api, purchase.id, 'quality-control');

    const final = await advance(api, purchase.id, 'warehouse-receipt');
    expect(final.stages.find((s) => s.key === 'warehouse-receipt')!.done).toBe(true);
    const material = await (await api.get(`${API}/materials/${card.id}`)).json();
    expect(material.stock).toBe(30);
    expect(material.unitCost).toBe(8);
  });

  test('closing the first stage from the screen reaches the server', async ({ page }) => {
    const { api } = await adminApi();
    const purchase = await (await api.post(`${API}/purchases`, { data: { title: 'مرحلة من الشاشة', quantity: 2, unit: 'pcs', priority: 'normal' } })).json();
    await signInAsAdmin(page);
    await page.goto(`/procurement/requests/${purchase.id}`);
    const stageDone = async () => (await (await api.get(`${API}/purchases/${purchase.id}`)).json()).stages[0].done;
    await page.getByRole('button', { name: 'تأكيد إتمام المرحلة' }).first().click();
    await expect.poll(stageDone).toBe(true);
  });

  test('the detail screen of a request shows the stages from the server', async ({ page }) => {
    const { api } = await adminApi();
    const purchase = await (await api.post(`${API}/purchases`, { data: { title: 'عرض المراحل', quantity: 1, unit: 'pcs', priority: 'normal' } })).json();
    await signInAsAdmin(page);
    await page.goto(`/procurement/requests/${purchase.id}`);
    await expect(page.getByText('عرض المراحل').first()).toBeVisible();
    await expect(page.getByText('مشاركة المعلومات الفنية').first()).toBeVisible();
    // out of order stays refused by the server
    const response = await api.put(`${API}/purchases/${purchase.id}/stages/delivered`, { data: { done: true }, headers: { 'If-Match': `"${purchase.version}"` } });
    expect(response.status()).toBe(422);
  });
});
