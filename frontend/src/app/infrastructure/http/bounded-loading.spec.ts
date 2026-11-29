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

  it('never asks for the whole stock ledger', async () => {
    const backend = TestBed.inject(HttpTestingController);
    const repository = TestBed.inject(HttpStockMovementRepository);
    let done = false;
    const loading = repository.getAll().then(() => (done = true));
    let requests = 0;

    while (!done && requests < 100) {
      for (const call of backend.match((r) => r.url.includes('/stock/movements'))) {
        requests++;
        const n = Number(new URL(call.request.urlWithParams, 'http://x').searchParams.get('page'));
        call.flush({ items: [], page: n, pageSize: 200, total: 2_000_060, hasNextPage: true });
      }
      await new Promise((resolve) => setTimeout(resolve));
    }
    await loading;

    expect(requests).toBe(5);
    expect(coverage.isPartial('movements')).toBe(true);
  });
});
