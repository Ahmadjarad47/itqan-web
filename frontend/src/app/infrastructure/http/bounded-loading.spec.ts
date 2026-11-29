import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DataCoverage } from '@core/data/data-coverage';
import { HttpStockMovementRepository } from './inventory/stock-movement.repository';
import { readPages } from './load-limits';

/** The app loads whole lists at start-up. With a large database it must stop at a limit and say that it did. */
describe('bounded list loading', () => {
  const page = (number: number, total: number, size = 200) => ({
    items: [{ n: number }],
    page: number,
    pageSize: size,
    total,
    hasNextPage: number * size < total,
  });

  let coverage: DataCoverage;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    coverage = TestBed.inject(DataCoverage);
  });

  it('reads a small list to the end and reports nothing missing', async () => {
    const asked: number[] = [];

    const items = await readPages(coverage, 'materials', 5, async (n) => (asked.push(n), page(n, 450)));

    expect(asked).toEqual([1, 2, 3]);
    expect(items).toHaveLength(3);
    expect(coverage.partial()).toBe(false);
  });

  it('stops at the limit and reports how much of the list it holds', async () => {
    const asked: number[] = [];

    await readPages(coverage, 'materials', 5, async (n) => (asked.push(n), page(n, 50_015)));

    expect(asked).toEqual([1, 2, 3, 4, 5]);
    expect(coverage.isPartial('materials')).toBe(true);
    expect(coverage.gaps()).toEqual([{ resource: 'materials', loaded: 5, total: 50_015 }]);
  });

  it('forgets a gap once the list fits again', async () => {
    await readPages(coverage, 'tasks', 1, async (n) => page(n, 999));
    await readPages(coverage, 'tasks', 1, async (n) => page(n, 10));

    expect(coverage.partial()).toBe(false);
  });

  it('asks the stock ledger for one filtered page and keeps the server total', async () => {
    const backend = TestBed.inject(HttpTestingController);
    const repository = TestBed.inject(HttpStockMovementRepository);
    const loading = repository.list({ type: 'receipt', warehouseId: '', q: 'INV-7' }, 3, 25);

    const calls = backend.match((r) => r.url.includes('/stock/movements'));
    expect(calls).toHaveLength(1);
    const query = new URL(calls[0].request.urlWithParams, 'http://x').searchParams;
    expect(Object.fromEntries(query)).toEqual({ type: 'receipt', q: 'INV-7', page: '3', pageSize: '25' });
    calls[0].flush({ items: [], page: 3, pageSize: 25, total: 2_000_060, hasNextPage: true });

    expect((await loading).total).toBe(2_000_060);
    backend.verify();
  });
});
