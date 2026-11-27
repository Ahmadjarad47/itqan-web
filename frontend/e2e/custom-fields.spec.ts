import { APIRequestContext, expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

interface Field {
  id: string;
  version: number;
}

async function defineField(api: APIRequestContext, entity: string, label: string, type = 'text', extra: object = {}): Promise<Field> {
  const response = await api.post(`${API}/custom-fields`, { data: { entity, type, label, required: false, options: [], placeholder: '', unit: '', active: true, showInList: false, ...extra } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function dropField(api: APIRequestContext, id: string): Promise<void> {
  const current = await (await api.get(`${API}/custom-fields/${id}`)).json();
  await api.delete(`${API}/custom-fields/${id}`, { headers: { 'If-Match': `"${current.version}"` } });
}

test.describe('Custom fields', () => {
  test('the administrator defines a field, reorders it and deletes it', async ({ page }) => {
    const label = `حقل اختبار ${stamp()}`;
    const { api } = await adminApi();
    await signInAsAdmin(page);
    await page.goto('/admin/fields');
    await page.getByRole('tab', { name: /الموردون/ }).click();
    await page.getByRole('button', { name: 'حقل جديد' }).first().click();
    await page.locator('input[formcontrolname=label]').fill(label);
    await page.getByRole('button', { name: 'حفظ' }).click();

    const fields = async () => (await (await api.get(`${API}/custom-fields?entity=supplier`)).json()) as { id: string; label: string; position: number }[];
    await expect.poll(async () => (await fields()).some((f) => f.label === label)).toBe(true);

    // a duplicate label in the same entity is refused with the server's message
    await page.getByRole('button', { name: 'حقل جديد' }).first().click();
    await page.locator('input[formcontrolname=label]').fill(label);
    await page.getByRole('button', { name: 'حفظ' }).click();
    await expect(page.getByText('تعذّرت إضافة الحقل')).toBeVisible();
    await page.getByRole('button', { name: 'إلغاء' }).click();

    // move it up: the server's order changes
    const row = page.locator('.item', { hasText: label });
    const before = (await fields()).find((f) => f.label === label)!.position;
    await row.getByRole('button', { name: 'أعلى' }).click();
    await expect.poll(async () => (await fields()).find((f) => f.label === label)!.position).toBeLessThan(before);

    await row.getByRole('button', { name: 'حذف' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(async () => (await fields()).some((f) => f.label === label)).toBe(false);
  });

  test('a value typed on a supplier is saved with the record and survives a reload', async ({ page }) => {
    const label = `قيمة اختبار ${stamp()}`;
    const { api } = await adminApi();
    const field = await defineField(api, 'supplier', label);
    const name = `مورد حقول ${stamp()}`;
    try {
      await signInAsAdmin(page);
      await page.goto('/procurement/suppliers');
      await page.getByRole('button', { name: 'مورد جديد' }).click();
      await page.locator('input[formcontrolname=name]').fill(name);
      await page.locator('app-custom-fields-form input').last().fill('قيمة مخصصة');
      await page.locator('app-custom-fields-form input').last().blur();
      await page.getByRole('button', { name: 'حفظ' }).click();

      const stored = async () => {
        const list = (await (await api.get(`${API}/suppliers?q=${encodeURIComponent(name)}`)).json()) as { name: string; customFields: Record<string, string> }[];
        return list.find((s) => s.name === name)?.customFields?.[field.id];
      };
      await expect.poll(stored).toBe('قيمة مخصصة');

      await page.reload();
      const row = page.locator('tbody tr', { hasText: name });
      await row.getByRole('button', { name: 'تعديل' }).click();
      await expect(page.locator('app-custom-fields-form input').last()).toHaveValue('قيمة مخصصة');
    } finally {
      await dropField(api, field.id);
    }
  });

  test('a field of a wrong value is refused by the server (select needs one of its options)', async () => {
    const { api } = await adminApi();
    const field = await defineField(api, 'supplier', `قائمة ${stamp()}`, 'select', { options: ['أ', 'ب'] });
    try {
      const suppliers = (await (await api.get(`${API}/suppliers`)).json()) as { id: string }[];
      const target = await (await api.get(`${API}/suppliers/${suppliers[0].id}`)).json();
      const response = await api.put(`${API}/custom-fields/values/supplier/${target.id}`, { data: { values: { [field.id]: 'غير موجود' } }, headers: { 'If-Match': `"${target.version}"` } });
      expect(response.status()).toBe(400);
    } finally {
      await dropField(api, field.id);
    }
  });
});
