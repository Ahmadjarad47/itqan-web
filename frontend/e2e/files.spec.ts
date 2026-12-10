import { expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();
const pdf = (text: string) => ({ name: `${text}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4 ${text}`) });

interface Stored {
  id: string;
  fileName: string;
  kind: string;
  size: number;
  folderId?: string | null;
}

interface StoredFolder {
  id: string;
  parentId: string | null;
  name: string;
}

async function filesOf(ownerType: string, ownerId: string, subKey = ''): Promise<Stored[]> {
  const { api } = await adminApi();
  return (await api.get(`${API}/files?ownerType=${ownerType}&ownerId=${ownerId}${subKey ? `&subKey=${subKey}` : ''}`)).json();
}

async function allFilesOf(nodeId: string): Promise<Stored[]> {
  const { api } = await adminApi();
  return (await api.get(`${API}/files?ownerType=bom-node&ownerId=${nodeId}&all=true`)).json();
}

async function foldersOf(nodeId: string): Promise<StoredFolder[]> {
  const { api } = await adminApi();
  return (await api.get(`${API}/folders?ownerType=bom-node&ownerId=${nodeId}`)).json();
}

async function newProject(code: string) {
  const { api } = await adminApi();
  return (await api.post(`${API}/projects`, { data: { code, name: 'ملفات', customer: 'x', programId: null, productionQuantity: 1, dueDate: '2027-09-01', discipline: 'mechanical', description: '' } })).json();
}

test.describe('Files', () => {
  test('a component keeps its files in folders: create, upload, open in the viewer, rename, move, delete', async ({ page }) => {
    const { api } = await adminApi();
    const project = await newProject(`F${stamp()}`);
    const nodeId: string = project.rootNodeId;
    const folderName = `رسومات-${stamp()}`;
    const otherName = `أرشيف-${stamp()}`;

    await signInAsAdmin(page);
    await page.goto(`/projects/${project.id}/items/${nodeId}`);
    await expect(page.getByText('لا توجد ملفات بعد')).toBeVisible();

    // create two folders from the page
    for (const name of [folderName, otherName]) {
      await page.getByRole('button', { name: 'فولدر جديد هنا' }).click();
      await page.locator('#folder-name').fill(name);
      await page.getByRole('dialog').getByRole('button', { name: 'إنشاء' }).click();
      await expect(page.locator('.card-folder', { hasText: name })).toBeVisible();
    }
    expect((await foldersOf(nodeId)).map((f) => f.name).sort()).toEqual([folderName, otherName].sort());

    // open the first folder and upload a drawing into it (no kind is chosen: the server infers it)
    await page.locator('.card-folder', { hasText: folderName }).getByRole('button', { name: new RegExp(folderName) }).click();
    await expect(page.locator('.crumb--current')).toHaveText(folderName);
    const name = `drawing-${stamp()}`;
    await page.locator('app-folder-browser app-file-drop input[type=file]').setInputFiles(pdf(name));
    await expect(page.locator('.file', { hasText: `${name}.pdf` })).toBeVisible();
    const folder = (await foldersOf(nodeId)).find((f) => f.name === folderName)!;
    const stored = (await allFilesOf(nodeId)).find((f) => f.fileName === `${name}.pdf`)!;
    expect(stored.folderId).toBe(folder.id);
    expect(stored.kind).toBe('drawing2d');
    expect(await (await api.get(`${API}/files/${stored.id}/content`)).text()).toBe(`%PDF-1.4 ${name}`);

    // the file opens in the viewer page; back returns to the same folder
    await page.locator('.file', { hasText: `${name}.pdf` }).getByRole('link', { name: `${name}.pdf` }).click();
    await expect(page).toHaveURL(new RegExp(`/items/${nodeId}/files/${stored.id}`));
    await expect(page.getByRole('heading', { name: `${name}.pdf` })).toBeVisible();
    await page.getByRole('link', { name: 'العودة إلى الملفات' }).click();
    await expect(page.locator('.crumb--current')).toHaveText(folderName);

    // rename the folder
    const renamed = `${folderName}-م`;
    await page.locator('.crumb').first().click();
    await page.locator('.card-folder', { hasText: folderName }).getByRole('button', { name: 'خيارات الفولدر' }).click();
    await page.getByRole('menuitem', { name: 'إعادة تسمية' }).click();
    await page.locator('#folder-name').fill(renamed);
    await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
    await expect(page.locator('.card-folder', { hasText: renamed })).toBeVisible();
    await expect.poll(async () => (await foldersOf(nodeId)).map((f) => f.name)).toContain(renamed);

    // move the file into the other folder (move dialog with the folder picker)
    await page.locator('.card-folder', { hasText: renamed }).getByRole('button', { name: new RegExp(renamed) }).click();
    await page.locator('.file', { hasText: `${name}.pdf` }).getByRole('button', { name: 'خيارات الملف' }).click();
    await page.getByRole('menuitem', { name: 'نقل إلى…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: otherName }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'نقل' }).click();
    const other = (await foldersOf(nodeId)).find((f) => f.name === otherName)!;
    await expect.poll(async () => (await allFilesOf(nodeId)).find((f) => f.id === stored.id)?.folderId).toBe(other.id);

    // delete the other folder with the file inside: the confirmation counts it
    await page.locator('.crumb').first().click();
    await page.locator('.card-folder', { hasText: otherName }).getByRole('button', { name: 'خيارات الفولدر' }).click();
    await page.getByRole('menuitem', { name: 'حذف' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('1 ملف');
    await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
    await expect.poll(async () => (await allFilesOf(nodeId)).length).toBe(0);
    expect((await foldersOf(nodeId)).map((f) => f.name)).not.toContain(otherName);
  });

  test('a file with a wrong extension is refused on the screen', async ({ page }) => {
    const project = await newProject(`G${stamp()}`);
    await signInAsAdmin(page);
    await page.goto(`/projects/${project.id}/items/${project.rootNodeId}`);
    await page.locator('app-folder-browser app-file-drop input[type=file]').setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
    await expect(page.getByText('ملفات غير مقبولة')).toBeVisible();
    expect(await allFilesOf(project.rootNodeId)).toHaveLength(0);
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
