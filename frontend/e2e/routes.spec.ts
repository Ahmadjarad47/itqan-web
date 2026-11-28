import { expect, Page, test } from '@playwright/test';
import { adminApi, API, DEMO_PASSWORD, signIn, signInAsAdmin } from './support';

/** Opens a page and collects what a user would not want to see: console errors and failed API calls. */
function watch(page: Page): { problems: string[] } {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('401') && !/font|fonts.g/i.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => problems.push(`exception: ${e.message.slice(0, 200)}`));
  page.on('response', (r) => {
    const url = r.url();
    // the first start-up asks for a renewal that is refused when nobody is signed in: expected
    if (url.includes('/api/') && r.status() >= 400 && !url.includes('/auth/refresh')) problems.push(`${r.status()} ${r.request().method()} ${url.replace(/^https?:\/\/[^/]+/, '')}`);
  });
  return { problems };
}

test.describe('Every screen opens against the real server without errors', () => {
  test('the administrator opens every route', async ({ page }) => {
    test.setTimeout(240_000);
    const { api } = await adminApi();
    const projects = (await (await api.get(`${API}/projects?q=ATL-200`)).json()).items;
    const project = projects.find((p: { code: string }) => p.code === 'ATL-200');
    const tree = (await (await api.get(`${API}/projects/${project.id}/tree`)).json()).nodes as { id: string; parentId: string | null }[];
    const child = tree.find((n) => n.parentId)!;
    const material = (await (await api.get(`${API}/materials?pageSize=1`)).json()).items[0];
    const warehouse = (await (await api.get(`${API}/warehouses`)).json())[0];
    const purchase = (await (await api.get(`${API}/purchases?pageSize=1`)).json()).items[0];

    const routes = [
      '/dashboard',
      '/projects',
      `/projects/${project.id}`,
      `/projects/${project.id}/items/${child.id}`,
      '/costing',
      '/procurement/requests',
      `/procurement/requests/${purchase.id}`,
      '/procurement/suppliers',
      '/warehouse/dashboard',
      '/warehouse/items',
      `/warehouse/items/${material.id}`,
      `/warehouse/sites/${warehouse.id}`,
      '/warehouse/supply',
      '/warehouse/movements',
      '/warehouse/movements?tab=out',
      '/production/pool',
      '/production/gantt',
      `/production/routing/${child.id}`,
      '/tasks/manage',
      '/tasks/mine',
      '/admin/users',
      '/admin/roles',
      '/admin/fields',
    ];

    await signInAsAdmin(page);
    const seen = watch(page);
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      await page.waitForTimeout(700);
      expect(page.url(), `${route} stays on its own screen`).not.toContain('/forbidden');
    }
    expect(seen.problems).toEqual([]);
  });

  for (const [email, landing] of [
    ['u-pm@factory.example', '/dashboard'],
    ['u-eng@factory.example', '/dashboard'],
    ['u-buyer@factory.example', '/procurement/requests'],
    ['u-store@factory.example', '/warehouse/dashboard'],
    ['e-1@factory.example', '/tasks/mine'],
  ] as const) {
    test(`${email} signs in, lands on a screen they may open, and sees no errors`, async ({ page }) => {
      await signIn(page, email, DEMO_PASSWORD);
      const seen = watch(page);
      await page.goto(landing);
      await expect(page.locator('main')).toBeVisible();
      await page.waitForTimeout(1500);
      expect(page.url()).not.toContain('/forbidden');
      expect(seen.problems).toEqual([]);
    });
  }
});
