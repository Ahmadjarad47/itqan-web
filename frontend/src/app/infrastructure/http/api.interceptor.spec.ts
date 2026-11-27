import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ApiError } from './api-error';
import { apiInterceptor } from './api.interceptor';
import { HttpAuthGateway } from './http-auth.gateway';

describe('apiInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: HttpAuthGateway;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(HttpAuthGateway);

    const login = auth.login('a@b.c', 'x');
    backend.expectOne('/api/v1/auth/login').flush({ accessToken: 'one', expiresAt: '', mustChangePassword: false });
    await login;
  });

  afterEach(() => backend.verify());

  it('adds the bearer token to API calls only', async () => {
    const api = firstValueFrom(http.get('/api/v1/projects'));
    const call = backend.expectOne('/api/v1/projects');
    expect(call.request.headers.get('Authorization')).toBe('Bearer one');
    call.flush([]);
    await api;

    const other = firstValueFrom(http.get('/assets/x.json'));
    const asset = backend.expectOne('/assets/x.json');
    expect(asset.request.headers.has('Authorization')).toBe(false);
    asset.flush({});
    await other;
  });

  it('renews the token once on a 401 and retries the call', async () => {
    const result = firstValueFrom(http.get('/api/v1/projects'));
    backend.expectOne('/api/v1/projects').flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/v1/auth/refresh').flush({ accessToken: 'two', expiresAt: '', mustChangePassword: false });
    const retry = backend.expectOne('/api/v1/projects');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer two');
    retry.flush(['ok']);
    expect(await result).toEqual(['ok']);
  });

  it('shares one renewal between calls that fail together', async () => {
    const first = firstValueFrom(http.get('/api/v1/a'));
    const second = firstValueFrom(http.get('/api/v1/b'));
    backend.expectOne('/api/v1/a').flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/v1/b').flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/v1/auth/refresh').flush({ accessToken: 'two', expiresAt: '', mustChangePassword: false });
    backend.expectOne('/api/v1/a').flush(1);
    backend.expectOne('/api/v1/b').flush(2);
    expect(await Promise.all([first, second])).toEqual([1, 2]);
  });

  it('gives up and ends the session when the renewal is refused', async () => {
    const result = firstValueFrom(http.get('/api/v1/projects'));
    backend.expectOne('/api/v1/projects').flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/v1/auth/refresh').flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(result).rejects.toBeInstanceOf(ApiError);
    expect(auth.accessToken()).toBeNull();
    expect(auth.expiredCount()).toBe(1);
  });

  it('turns problem+json into an ApiError with the Arabic detail and the code', async () => {
    const result = firstValueFrom(http.put('/api/v1/suppliers/1', {}));
    backend.expectOne('/api/v1/suppliers/1').flush(
      { title: 'تعارض', status: 409, detail: 'الاسم مستخدم', code: 'Supplier.NameTaken', errors: { name: ['مكرر'] } },
      { status: 409, statusText: 'Conflict' },
    );
    const error = (await result.catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('الاسم مستخدم');
    expect(error.code).toBe('Supplier.NameTaken');
    expect(error.isConflict).toBe(true);
    expect(error.fieldErrors['name']).toEqual(['مكرر']);
  });

  it('reports a stale record (412) and an unreachable server (0)', async () => {
    const stale = firstValueFrom(http.put('/api/v1/x', {}));
    backend.expectOne('/api/v1/x').flush({ code: 'Concurrency.Stale', detail: 'تغيّر السجل' }, { status: 412, statusText: 'Precondition Failed' });
    expect(((await stale.catch((e: unknown) => e)) as ApiError).isStale).toBe(true);

    const down = firstValueFrom(http.get('/api/v1/y'));
    backend.expectOne('/api/v1/y').error(new ProgressEvent('error'), { status: 0 });
    expect(((await down.catch((e: unknown) => e)) as ApiError).code).toBe('Network.Unreachable');
  });
});
