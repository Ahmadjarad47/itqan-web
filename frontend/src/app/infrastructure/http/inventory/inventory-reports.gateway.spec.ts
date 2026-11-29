import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpInventoryReportsGateway } from './inventory-reports.gateway';

describe('HttpInventoryReportsGateway', () => {
  let gateway: HttpInventoryReportsGateway;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    gateway = TestBed.inject(HttpInventoryReportsGateway);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  const expectGet = (path: string, params: Record<string, string>) => {
    const request = backend.expectOne((r) => r.url === path);
    expect(request.request.method).toBe('GET');
    expect(Object.fromEntries(request.request.params.keys().map((k) => [k, request.request.params.get(k)]))).toEqual(params);
    return request;
  };

  it('reads one filtered page of the supply requests and leaves empty filters out', async () => {
    const page = gateway.supplyRequests({ segment: 'late', q: ' PR-7 ', warehouseId: '', sort: 'eta' }, 2, 25);
    expectGet('/api/v1/inventory/supply-requests', { segment: 'late', q: 'PR-7', sort: 'eta', page: '2', pageSize: '25' }).flush({ items: [], total: 54 });
    expect((await page).total).toBe(54);
  });

  it('reads the dashboard, and one page of the supply suggestions', async () => {
    const dashboard = gateway.dashboard();
    expectGet('/api/v1/inventory/dashboard', {}).flush({ totals: { materials: 3 }, warehouses: [], alerts: [] });
    expect((await dashboard).totals.materials).toBe(3);

    const suggestions = gateway.supplySuggestions({ hasOpenRequest: false, q: '' }, 1, 12);
    expectGet('/api/v1/inventory/supply-suggestions', { hasOpenRequest: 'false', page: '1', pageSize: '12' }).flush({ items: [], total: 0 });
    expect((await suggestions).total).toBe(0);
  });

  it("reads one page of a card's history and leaves empty filters out", async () => {
    const all = gateway.history('m1', { type: '', incoming: false }, 1, 50);
    expectGet('/api/v1/materials/m1/history', { page: '1', pageSize: '50' }).flush({ items: [], total: 0 });
    await all;

    const bought = gateway.history('m1', { type: 'receipt', incoming: true }, 2, 25);
    expectGet('/api/v1/materials/m1/history', { type: 'receipt', incoming: 'true', page: '2', pageSize: '25' }).flush({ items: [], total: 30 });
    expect((await bought).total).toBe(30);
  });

  it('sends the warehouse and the period of each report, and leaves out a missing warehouse', async () => {
    const all = gateway.stagnant(null, 60);
    expectGet('/api/v1/inventory/reports/stagnant', { days: '60' }).flush([]);
    await all;

    const moving = gateway.moving('w1', 30, 15);
    expectGet('/api/v1/inventory/reports/moving', { warehouseId: 'w1', days: '30', limit: '15' }).flush([]);
    await moving;

    const expiring = gateway.expiring('w1', 90);
    expectGet('/api/v1/inventory/reports/expiring', { warehouseId: 'w1', days: '90' }).flush([]);
    await expiring;

    const critical = gateway.critical('w2');
    expectGet('/api/v1/inventory/reports/critical', { warehouseId: 'w2' }).flush([
      { item: { materialId: 'm1', code: 'A', name: 'a', unit: 'kg' }, quantity: 1, stock: 4, minStock: 10, maxStock: 0, level: 'low' },
    ]);
    expect((await critical)[0].level).toBe('low');
  });

  it('reads a card ledger and checks for similar cards', async () => {
    const ledger = gateway.ledger('m1');
    backend.expectOne('/api/v1/materials/m1/ledger').flush({ materialId: 'm1', rows: [], lots: [] });
    expect((await ledger).materialId).toBe('m1');

    const similar = gateway.similar('  صاج فولاذ  ');
    expectGet('/api/v1/materials/similar', { text: 'صاج فولاذ' }).flush([{ id: 'm2', code: 'R-2', name: 'صاج', score: 1 }]);
    expect((await similar)[0].score).toBe(1);
  });
});
