import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { duplicatePostInterceptor } from './duplicate-post.interceptor';

describe('duplicatePostInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([duplicatePostInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('sends a double-clicked POST once and gives both callers the same answer', async () => {
    const body = { title: 'طلب', quantity: 1 };
    const first = firstValueFrom(http.post('/api/v1/purchases', body));
    const second = firstValueFrom(http.post('/api/v1/purchases', { ...body }));
    backend.expectOne('/api/v1/purchases').flush({ id: 'p1', number: 'PR-2026-001' });
    expect(await first).toEqual({ id: 'p1', number: 'PR-2026-001' });
    expect(await second).toEqual({ id: 'p1', number: 'PR-2026-001' });
  });

  it('sends POSTs with different bodies, and the same POST again once the first has answered', async () => {
    const a = firstValueFrom(http.post('/api/v1/purchases', { title: 'a' }));
    const b = firstValueFrom(http.post('/api/v1/purchases', { title: 'b' }));
    const calls = backend.match('/api/v1/purchases');
    expect(calls.length).toBe(2);
    calls.forEach((call, i) => call.flush({ id: `p${i}` }));
    await Promise.all([a, b]);

    const again = firstValueFrom(http.post('/api/v1/purchases', { title: 'a' }));
    backend.expectOne('/api/v1/purchases').flush({ id: 'p3' });
    expect(await again).toEqual({ id: 'p3' });
  });

  it('gives every POST sent its own Idempotency-Key, and none to other methods', async () => {
    const a = firstValueFrom(http.post('/api/v1/purchases', { title: 'a' }));
    const b = firstValueFrom(http.post('/api/v1/purchases', { title: 'b' }));
    const get = firstValueFrom(http.get('/api/v1/purchases'));
    const posts = backend.match((r) => r.method === 'POST');
    const keys = posts.map((call) => call.request.headers.get('Idempotency-Key'));
    expect(keys.every((k) => !!k && k.length >= 32)).toBe(true);
    expect(new Set(keys).size).toBe(2);
    const read = backend.expectOne((r) => r.method === 'GET');
    expect(read.request.headers.has('Idempotency-Key')).toBe(false);
    posts.forEach((call) => call.flush({}));
    read.flush([]);
    await Promise.all([a, b, get]);
  });

  it('never joins PUT or DELETE (their If-Match already refuses a repeat)', async () => {
    const one = firstValueFrom(http.put('/api/v1/nodes/n1', { name: 'x' }));
    const two = firstValueFrom(http.put('/api/v1/nodes/n1', { name: 'x' }));
    const calls = backend.match('/api/v1/nodes/n1');
    expect(calls.length).toBe(2);
    calls.forEach((call) => call.flush({}));
    await Promise.all([one, two]);
  });
});
