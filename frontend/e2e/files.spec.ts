import { expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();
const pdf = (text: string) => ({ name: `${text}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4 ${text}`) });

interface Stored {
  id: string;
  fileName: string;
  kind: string;
  size: number;
}

async function filesOf(ownerType: string, ownerId: string, subKey = ''): Promise<Stored[]> {
  const { api } = await adminApi();
  return (await api.get(`${API}/files?ownerType=${ownerType}&ownerId=${ownerId}${subKey ? `&subKey=${subKey}` : ''}`)).json();
}

test.describe('Files', () => {
  test('a drawing uploaded on a component reaches the object store; it downloads and deletes', async ({ page }) => {
    const { api } = await adminApi();
    const project = await (await api.post(`${API}/projects`, { data: { code: `F${stamp()}`, name: 'ملفات', customer: 'x', programId: null, productionQuantity: 1, dueDate: '2027-09-01', discipline: 'mechanical', description: '' } })).json();
    const nodeId = project.rootNodeId;

    await signInAsAdmin(page);
    await page.goto(`/projects/${project.id}/items/${nodeId}`);
    const name = `drawing-${stamp()}`;
    await page.locator('app-file-drop input[type=file]').first().setInputFiles(pdf(name));
    await expect.poll(async () => (await filesOf('bom-node', nodeId)).map((f) => f.fileName)).toContain(`${name}.pdf`);
    const stored = (await filesOf('bom-node', nodeId)).find((f) => f.fileName === `${name}.pdf`)!;
    expect(stored.kind).toBe('drawing2d');

    // the bytes come back the same
    const content = await api.get(`${API}/files/${stored.id}/content`);
    expect(await content.text()).toBe(`%PDF-1.4 ${name}`);

    // the screen lists it and downloads it with its name
    await page.reload();
    const link = page.getByRole('button', { name: `${name}.pdf` });
    await expect(link).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect(download.suggestedFilename()).toBe(`${name}.pdf`);

    // delete it from the screen
    await page.locator('.file', { hasText: `${name}.pdf` }).getByRole('button', { name: 'حذف الملف' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(async () => (await filesOf('bom-node', nodeId)).length).toBe(0);
  });

  test('a file with a wrong extension is refused on the screen', async ({ page }) => {
    const { api } = await adminApi();
    const project = await (await api.post(`${API}/projects`, { data: { code: `G${stamp()}`, name: 'ملفات 2', customer: 'x', programId: null, productionQuantity: 1, dueDate: '2027-09-01', discipline: 'mechanical', description: '' } })).json();
    await signInAsAdmin(page);
    await page.goto(`/projects/${project.id}/items/${project.rootNodeId}`);
    await page.locator('app-file-drop input[type=file]').first().setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
    await expect(page.getByText('ملفات غير مقبولة')).toBeVisible();
    expect(await filesOf('bom-node', project.rootNodeId)).toHaveLength(0);

  });

  test('a stage of a purchase request keeps its own files', async ({ page }) => {
    const { api } = await adminApi();
    const purchase = await (await api.post(`${API}/purchases`, { data: { title: 'ملفات المرحلة', quantity: 1, unit: 'pcs', priority: 'normal' } })).json();
    await signInAsAdmin(page);
    await page.goto(`/procurement/requests/${purchase.id}`);
    const name = `spec-${stamp()}`;
    await page.locator('app-file-drop input[type=file]').first().setInputFiles(pdf(name));
    await expect.poll(async () => (await filesOf('purchase', purchase.id, 'technical-info')).map((f) => f.fileName)).toContain(`${name}.pdf`);
    await page.reload();
    await expect(page.getByText(`${name}.pdf`).first()).toBeVisible();
  });
});
