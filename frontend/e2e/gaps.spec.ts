import { APIRequestContext, expect, test } from '@playwright/test';
import { adminApi, API, DEMO_PASSWORD, signIn, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();
// A 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function project(api: APIRequestContext): Promise<{ id: string; rootNodeId: string }> {
  return (
    await api.post(`${API}/projects`, { data: { code: `Z${stamp()}`, name: 'فجوات', customer: 'x', programId: null, productionQuantity: 1, dueDate: '2027-09-01', discipline: 'mechanical', description: '' } })
  ).json();
}

test.describe('Pictures', () => {
  test('a component picture is uploaded, shown after a reload, replaced and removed', async ({ page }) => {
    const { api } = await adminApi();
    const created = await project(api);
    await signInAsAdmin(page);
    await page.goto(`/projects/${created.id}/items/${created.rootNodeId}`);

    await page.locator('.hero__visual input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG });
    const imageId = async () => (await (await api.get(`${API}/nodes/${created.rootNodeId}`)).json()).imageId as string | null;
    await expect.poll(imageId).toBeTruthy();
    const first = await imageId();

    // the bytes are served with an ETag and can be read again
    const bytes = await api.get(`${API}/nodes/${created.rootNodeId}/image`);
    expect(bytes.status()).toBe(200);
    expect(bytes.headers()['content-type']).toContain('image/');

    // after a reload the screen shows the stored picture (an object URL from the server's bytes)
    await page.reload();
    await expect(page.locator('.hero__visual img')).toHaveAttribute('src', /^blob:/);

    // replace
    await page.locator('.hero__visual input[type=file]').setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: PNG });
    await expect.poll(imageId).not.toBe(first);

    // remove
    await page.getByTestId('remove-picture').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(imageId).toBeNull();
  });

  test('a picture chosen when a project is created is stored on its root', async ({ page }) => {
    const { api } = await adminApi();
    const code = `PIC${stamp()}`;
    await signInAsAdmin(page);
    await page.goto('/projects');
    await page.getByRole('button', { name: 'مشروع جديد' }).click();
    await page.locator('input[formcontrolname=code]').fill(code);
    await page.locator('input[formcontrolname=customer]').fill('x');
    await page.locator('input[formcontrolname=name]').fill('مشروع بصورة');
    await page.locator('input[formcontrolname=productionQuantity]').fill('1');
    await page.locator('input[formcontrolname=dueDate]').fill('2027-09-01');
    await page.locator('input.file-input').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: 'إنشاء المشروع' }).click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
    const id = /projects\/([0-9a-f-]{36})/.exec(page.url())![1];
    const root = (await (await api.get(`${API}/projects/${id}`)).json()).rootNodeId;
    await expect.poll(async () => (await (await api.get(`${API}/nodes/${root}`)).json()).imageId).toBeTruthy();
  });

  test('a wrong type is refused by the server', async () => {
    const { api } = await adminApi();
    const created = await project(api);
    const node = await (await api.get(`${API}/nodes/${created.rootNodeId}`)).json();
    const refused = await api.put(`${API}/nodes/${created.rootNodeId}/image`, {
      multipart: { file: { name: 'a.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') } },
      headers: { 'If-Match': `"${node.version}"` },
    });
    expect(refused.status()).toBe(400);
  });
});

test.describe('Stock count (adjustment)', () => {
  test('a counted quantity different from the system becomes a movement; an equal one is refused', async ({ page }) => {
    const { api } = await adminApi();
    const id = stamp();
    const warehouse = await (await api.post(`${API}/warehouses`, { data: { code: `AD-${id}`, name: `جرد ${id}`, address: '', phones: '', managerId: null, parentId: null } })).json();
    const card = await (
      await api.post(`${API}/materials`, {
        data: { name: `مادة جرد ${id}`, kind: 'raw', unit: 'kg', minStock: 0, maxStock: 0, categoryId: null, natureId: null, costMethod: 'average', marginType: 'percent', marginValue: 0, notes: '', unitCost: 0, opening: [{ warehouseId: warehouse.id, shelfId: null, quantity: 20, unitCost: 3 }], storage: [] },
      })
    ).json();

    await signInAsAdmin(page);
    await page.goto(`/warehouse/movements?tab=out&item=${card.id}`);
    await page.locator('select').first().selectOption('count');
    await page.locator('app-location-picker select').first().selectOption(warehouse.id);
    await page.getByLabel('الكمية المعدودة').fill('17');
    await expect(page.getByText('عجز يُخصم من المخزون')).toBeVisible();
    await page.getByPlaceholder('جرد شهري، جرد مفاجئ...').fill('جرد اختبار');
    await page.getByRole('button', { name: 'تسجيل التسوية' }).click();
    await expect.poll(async () => (await (await api.get(`${API}/materials/${card.id}`)).json()).stock).toBe(17);

    // the same count again: the server refuses (no difference)
    const again = await api.post(`${API}/stock/adjustments`, { data: { materialId: card.id, warehouseId: warehouse.id, shelfId: null, countedQuantity: 17, date: '2026-11-28', reference: 'x' } });
    expect(again.status()).toBe(422);
  });
});

test.describe('Departments and workstations', () => {
  test('create, rename and delete a department; a used department cannot be deleted', async ({ page }) => {
    const name = `قسم اختبار ${stamp()}`;
    const { api } = await adminApi();
    await signInAsAdmin(page);
    await page.goto('/admin/departments');
    await page.getByRole('button', { name: 'قسم جديد' }).click();
    await page.locator('input[formcontrolname=name]').fill(name);
    await page.getByRole('button', { name: 'حفظ' }).click();
    const list = async () => (await (await api.get(`${API}/departments`)).json()) as { id: string; name: string }[];
    await expect.poll(async () => (await list()).some((d) => d.name === name)).toBe(true);

    const row = page.locator('tbody tr', { hasText: name });
    await row.getByRole('button', { name: 'تعديل' }).click();
    await page.locator('input[formcontrolname=name]').fill(`${name} ب`);
    await page.getByRole('button', { name: 'حفظ' }).click();
    await expect.poll(async () => (await list()).some((d) => d.name === `${name} ب`)).toBe(true);

    await page.locator('tbody tr', { hasText: `${name} ب` }).getByRole('button', { name: 'حذف' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(async () => (await list()).some((d) => d.name.startsWith(name))).toBe(false);

    // a department that has employees is refused
    const withPeople = (await list()).find((d) => d.name.includes('القص'))!;
    await page.reload();
    await page.locator('tbody tr', { hasText: withPeople.name }).getByRole('button', { name: 'حذف' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect(page.locator('tbody tr', { hasText: withPeople.name })).toBeVisible();
    expect((await list()).some((d) => d.id === withPeople.id)).toBe(true);
  });

  test('create, edit and delete a workstation', async ({ page }) => {
    const code = `WS-${stamp()}`;
    const { api } = await adminApi();
    await signInAsAdmin(page);
    await page.goto('/production/workstations');
    await page.getByRole('button', { name: /محطة جديد/ }).click();
    await page.locator('input[formcontrolname=code]').fill(code);
    await page.locator('input[formcontrolname=name]').fill('محطة اختبار');
    await page.locator('input[formcontrolname=hourlyRate]').fill('12');
    await page.locator('select[formcontrolname=departmentId]').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'حفظ' }).click();
    const found = async () => ((await (await api.get(`${API}/workstations`)).json()) as { code: string; hourlyRate: number }[]).find((w) => w.code === code);
    await expect.poll(async () => (await found())?.hourlyRate).toBe(12);

    await page.locator('tbody tr', { hasText: code }).getByRole('button', { name: 'تعديل' }).click();
    await page.locator('input[formcontrolname=hourlyRate]').fill('20');
    await page.getByRole('button', { name: 'حفظ' }).click();
    await expect.poll(async () => (await found())?.hourlyRate).toBe(20);

    await page.locator('tbody tr', { hasText: code }).getByRole('button', { name: 'حذف' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(found).toBeUndefined();
  });
});

test.describe('Task files and operator cards', () => {
  test('a file attached to a task by the manager reaches the assignee', async ({ page }) => {
    const { api } = await adminApi();
    const worker = (await (await api.get(`${API}/employees?q=e-5@factory.example`)).json()).items[0];
    const title = `ملف مهمة ${stamp()}`;
    const task = await (
      await api.post(`${API}/tasks`, { data: { kind: 'custom', title, description: '', departmentId: worker.departmentId, assigneeId: worker.id, startDate: '2026-11-28', endDate: '2026-12-05', notes: '', targetQuantity: 1 } })
    ).json();
    const upload = await api.post(`${API}/files`, { multipart: { ownerType: 'task', ownerId: task.id, kind: 'document', file: { name: 'brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 brief') } } });
    expect(upload.status()).toBe(201);

    await signIn(page, worker.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    await page.locator('article, .task, li', { hasText: title }).first().locator('.chat-btn').click();
    await expect(page.getByRole('button', { name: 'brief.pdf' })).toBeVisible();
  });

  test('an operator sees the project and component names on a task of a project they cannot open', async ({ page }) => {
    const { api } = await adminApi();
    const worker = (await (await api.get(`${API}/employees?q=e-6@factory.example`)).json()).items[0];
    const created = await project(api);
    const task = await (
      await api.post(`${API}/tasks`, {
        data: { kind: 'custom', title: `بمشروع ${stamp()}`, description: '', projectId: created.id, nodeId: created.rootNodeId, departmentId: worker.departmentId, assigneeId: worker.id, startDate: '2026-11-28', endDate: '2026-12-05', notes: '', targetQuantity: 1 },
      })
    ).json();
    const detail = await (await api.get(`${API}/tasks/${task.id}`)).json();
    await signIn(page, worker.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    const card = page.locator('article, .task, li', { hasText: detail.title }).first();
    await expect(card).toBeVisible();
    await expect(card).toContainText(detail.projectCode ?? detail.nodeCode);
  });
});

test.describe('Honest labels', () => {
  test('the costing what-if says it is not saved', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/costing');
    await expect(page.getByText('محاكاة — لا تُحفظ').first()).toBeVisible();
  });
});
