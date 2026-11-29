import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PurchaseListFilter } from '@domain/ports/purchase-list';
import { HttpPurchaseRepository } from './purchase.repository';
import { HttpSupplierRepository } from './supplier.repository';

const all: PurchaseListFilter = { segment: 'all', q: '', projectId: '', involving: '', awardedTo: '' };

describe('Procurement lists', () => {
  let purchases: HttpPurchaseRepository;
  let suppliers: HttpSupplierRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    purchases = TestBed.inject(HttpPurchaseRepository);
    suppliers = TestBed.inject(HttpSupplierRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  /** The query the next request carries, and the request, to answer it. */
  const sent = () => {
    const request = backend.expectOne(() => true);
    const [path, query] = request.request.urlWithParams.split('?');
    return { request, path, query: Object.fromEntries(new URLSearchParams(query)) };
  };

  it('asks the server for each tab of the purchase list in its own words', async () => {
    const tabs = {
      all: {},
      quotes: { state: 'awaiting-quotes' },
      incoming: { state: 'incoming' },
      delayed: { state: 'late' },
      completed: { state: 'completed' },
      standalone: { withoutProject: 'true' },
    } as const;
    for (const [segment, words] of Object.entries(tabs)) {
      const page = purchases.search({ ...all, segment: segment as keyof typeof tabs }, 2, 50);
      const { request, path, query } = sent();
      expect(path).toBe('/api/v1/purchases');
      expect(query).toEqual({ ...words, page: '2', pageSize: '50' });
      request.flush({ items: [], total: 0 });
      await page;
    }
  });

  it('sends the search, the project and the two supplier filters', async () => {
    const page = purchases.search({ ...all, q: ' PR-7 ', projectId: 'p1', involving: 's1', awardedTo: 's2' }, 1, 25);
    const { request, query } = sent();
    expect(query).toEqual({ q: 'PR-7', projectId: 'p1', involving: 's1', supplierId: 's2', page: '1', pageSize: '25' });
    request.flush({ items: [], total: 0 });
    await page;
  });

  it('keeps each listed supplier version and how often it was chosen', async () => {
    const result = suppliers.list({ q: 'steel', category: '' }, 1, 50);
    const { request, query } = sent();
    expect(query).toEqual({ q: 'steel', page: '1', pageSize: '50' });
    request.flush({ items: [{ id: 's1', name: 'A', category: 'c', rating: 3, version: 7, awardedCount: 4 }], page: 1, pageSize: 50, total: 1 });
    const page = await result;
    expect(page.items[0].version).toBe(7);
    expect(page.awarded.get('s1')).toBe(4);
  });

  it('reads many suppliers by id in calls the server accepts', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `s${i}`);
    const result = suppliers.byIds(ids);
    const calls = backend.match(() => true);
    expect(calls.map((c) => new URLSearchParams(c.request.urlWithParams.split('?')[1]).getAll('ids').length)).toEqual([200, 1]);
    calls.forEach((c) => c.flush({ items: [], page: 1, pageSize: 200, total: 0 }));
    expect(await result).toEqual([]);
  });
});
