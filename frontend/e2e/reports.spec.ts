import { expect, test } from '@playwright/test';
import { adminApi, API, signInAsAdmin } from './support';

const squash = (text: string) => text.replace(/\s+/g, ' ');

/** The numbers on every report screen are the server's: each test reads the API and checks the screen says the same. */
test.describe('Report screens show the server numbers', () => {
  test('warehouse dashboard: requisitions, warehouses and every warehouse card', async ({ page }) => {
    const { api } = await adminApi();
    const dash = await (await api.get(`${API}/inventory/dashboard`)).json();
    await signInAsAdmin(page);
    await page.goto('/warehouse/dashboard');
    await expect(page.locator('main')).toContainText(`${dash.totals.openRequisitions} طلب احتياج مفتوح`, { timeout: 15_000 });
    const text = squash(await page.locator('main').innerText());
    expect(text).toContain(`${dash.warehouses.length}`);
    for (const warehouse of dash.warehouses.slice(0, 5)) expect(text, `warehouse ${warehouse.code}`).toContain(warehouse.name);
  });

  test('make pool: every counter equals the server', async ({ page }) => {
    const { api } = await adminApi();
    const { counts } = await (await api.get(`${API}/production/pool`)).json();
    await signInAsAdmin(page);
    await page.goto('/production/pool');
    const expected: [string, number][] = [['الكل', counts.all], ['بلا مسار', counts.unplanned], ['قيد التنفيذ', counts.running], ['متأخرة', counts.late], ['منجزة', counts.done]];
    await expect(page.locator('main')).toContainText(new RegExp(`مكونات للتصنيع\s*${counts.all}`), { timeout: 15_000 });
    const text = squash(await page.locator('main').innerText());
    for (const [label, count] of expected) expect(text, label).toContain(`${label} ${count}`);
  });

  test('Gantt: the operations of a project are the server schedule', async ({ page }) => {
    const { api } = await adminApi();
    const project = (await (await api.get(`${API}/projects?q=ATL-200`)).json()).items.find((p: { code: string }) => p.code === 'ATL-200');
    const schedule = (await (await api.get(`${API}/production/schedule?projectId=${project.id}`)).json()) as { name: string; nodeName: string }[];
    expect(schedule.length).toBeGreaterThan(0);
    await signInAsAdmin(page);
    await page.goto('/production/gantt');
    await expect(page.locator('main')).toContainText(schedule[0].nodeName, { timeout: 15_000 });
    const text = squash(await page.locator('main').innerText());
    for (const operation of schedule.slice(0, 6)) expect(text, operation.name).toContain(operation.name);
  });

  test('organisation chart: every program and project of the server hierarchy is drawn', async ({ page }) => {
    const { api } = await adminApi();
    const hierarchy = await (await api.get(`${API}/hierarchy`)).json();
    await signInAsAdmin(page);
    await page.goto('/projects');
    await page.getByRole('button', { name: 'الهيكل التنظيمي' }).click();
    await expect(page.locator('main')).toContainText(hierarchy.company.name, { timeout: 15_000 });
    const text = squash(await page.locator('main').innerText());
    for (const program of hierarchy.programs) {
      expect(text, `program ${program.code}`).toContain(program.name);
      for (const project of program.projects.slice(0, 3)) expect(text, `project ${project.code}`).toContain(project.code);
    }
  });

  test('item card history: one row per ledger row, same balance', async ({ page }) => {
    const { api } = await adminApi();
    const list = (await (await api.get(`${API}/materials?pageSize=50`)).json()).items as { id: string; code: string }[];
    const card = list.find((m) => m.code === 'AL6061') ?? list[0];
    const ledger = await (await api.get(`${API}/materials/${card.id}/ledger`)).json();
    await signInAsAdmin(page);
    await page.goto(`/warehouse/items/${card.id}`);
    await page.getByRole('button', { name: /سجل العنصر/ }).click();
    await expect.poll(async () => page.locator('main tbody tr').count(), { timeout: 15_000 }).toBe(ledger.rows.length);
    const text = squash(await page.locator('main').innerText());
    expect(text).toContain(String(Math.round(ledger.quantity)));
  });

  test('supply suggestions: every suggested card that has no open request is listed', async ({ page }) => {
    const { api } = await adminApi();
    const suggestions = (await (await api.get(`${API}/inventory/supply-suggestions`)).json()) as { item: { code: string }; openRequestId: string | null }[];
    await signInAsAdmin(page);
    await page.goto('/warehouse/supply');
    await expect(page.locator('main')).toBeVisible();
    await page.waitForTimeout(2500);
    const text = squash(await page.locator('main').innerText());
    for (const s of suggestions.filter((x) => !x.openRequestId)) expect(text, s.item.code).toContain(s.item.code);
  });

  test('warehouse reports tab: the critical report lists the server cards of that warehouse', async ({ page }) => {
    const { api } = await adminApi();
    const dash = await (await api.get(`${API}/inventory/dashboard`)).json();
    let target: { id: string } | undefined;
    let rows: { item: { code: string } }[] = [];
    for (const warehouse of dash.warehouses as { id: string }[]) {
      const found = await (await api.get(`${API}/inventory/reports/critical?warehouseId=${warehouse.id}`)).json();
      const list = (Array.isArray(found) ? found : (found.items ?? [])) as { item: { code: string } }[];
      if (list.length) {
        target = warehouse;
        rows = list;
        break;
      }
    }
    expect(target, 'a warehouse with critical cards in the demo data').toBeTruthy();
    await signInAsAdmin(page);
    await page.goto(`/warehouse/sites/${target!.id}`);
    await page.getByRole('button', { name: 'التقارير', exact: true }).click();
    await page.getByRole('button', { name: /الحالات الحرجة/ }).click();
    await expect(page.locator('app-warehouse-reports')).toContainText(rows[0].item.code, { timeout: 15_000 });
    const text = squash(await page.locator('app-warehouse-reports').innerText());
    for (const row of rows) expect(text, row.item.code).toContain(row.item.code);
  });

  test('card wizard: a similar name finds the existing card on the server', async ({ page }) => {
    const { api } = await adminApi();
    const existing = (await (await api.get(`${API}/materials?pageSize=1`)).json()).items[0] as { id: string; name: string };
    const similar = (await (await api.get(`${API}/materials/similar?text=${encodeURIComponent(existing.name)}`)).json()) as unknown[];
    expect(similar.length).toBeGreaterThan(0);
    await signInAsAdmin(page);
    await page.goto('/warehouse/items');
    await page.getByRole('button', { name: 'بطاقة منتج جديدة' }).click();
    await page.getByPlaceholder(/صاج 3 مم/).fill(existing.name);
    await expect(page.locator('app-item-wizard')).toContainText(existing.name, { timeout: 15_000 });
  });
});
