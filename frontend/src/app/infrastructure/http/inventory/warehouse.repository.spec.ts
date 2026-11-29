import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpWarehouseRepository } from './warehouse.repository';

describe('HttpWarehouseRepository stock', () => {
  let repository: HttpWarehouseRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpWarehouseRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  const params = (url: string) => {
    const request = backend.expectOne((r) => r.url === url);
    return { request, sent: Object.fromEntries(request.request.params.keys().map((k) => [k, request.request.params.get(k)])) };
  };

  it('reads one filtered page and keeps the value of every matching row next to it', async () => {
    const result = repository.stock('w1', { includeChildren: false, shelfId: 's1', q: ' AL ' }, 3, 25);
    const { request, sent } = params('/api/v1/warehouses/w1/stock');
    expect(sent).toEqual({ includeChildren: 'false', shelfId: 's1', q: 'AL', page: '3', pageSize: '25' });
    request.flush({ stockValue: 900, page: { items: [], page: 3, pageSize: 25, total: 61, hasNextPage: false } });
    expect(await result).toMatchObject({ total: 61, page: 3, stockValue: 900 });
  });

  it('leaves an empty shelf and search out', async () => {
    const result = repository.stock('w1', { includeChildren: true, shelfId: '', q: '  ' }, 1, 50);
    const { request, sent } = params('/api/v1/warehouses/w1/stock');
    expect(sent).toEqual({ includeChildren: 'true', page: '1', pageSize: '50' });
    request.flush({ stockValue: 0, page: { items: [], page: 1, pageSize: 50, total: 0 } });
    await result;
  });

  it('reads how full each shelf is', async () => {
    const result = repository.shelfUsage('w1');
    backend.expectOne('/api/v1/warehouses/w1/shelves/usage').flush([{ shelfId: 's1', items: 2, quantity: 10 }]);
    expect((await result)[0].quantity).toBe(10);
  });
});
