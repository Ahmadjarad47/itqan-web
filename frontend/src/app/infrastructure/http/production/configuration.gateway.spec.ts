import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { canBeAffected, canInfluence } from '@domain/models';
import { HttpConfigurationGateway } from './configuration.gateway';

describe('Configuration gateway (spec 13)', () => {
  let backend: HttpTestingController;
  let gateway: HttpConfigurationGateway;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    backend = TestBed.inject(HttpTestingController);
    gateway = TestBed.inject(HttpConfigurationGateway);
  });

  afterEach(() => backend.verify());

  it('classifies a component with the component version as the ETag', async () => {
    const done = gateway.classify('n1', 7, { variability: 'variable', criteria: ['development'], note: '', influenceRole: 'influencer', compatibility: [{ nodeId: 'n2', versionIds: ['v1'] }] });
    const put = backend.expectOne('/api/v1/nodes/n1/classification');
    expect(put.request.method).toBe('PUT');
    expect(put.request.headers.get('If-Match')).toBe('"7"');
    expect(put.request.body).toMatchObject({ variability: 'variable', influenceRole: 'influencer', compatibility: [{ nodeId: 'n2', versionIds: ['v1'] }] });
    put.flush({});
    await done;
  });

  it('sends a component that is both influencer and affected as "both" (C4)', async () => {
    const done = gateway.classify('n1', 2, { variability: 'fixed', criteria: [], note: '', influenceRole: 'both' });
    const put = backend.expectOne('/api/v1/nodes/n1/classification');
    expect(put.request.body).toMatchObject({ influenceRole: 'both' });
    put.flush({});
    await done;
  });

  it('lets a component that is both sit on either end of a relation (C4)', () => {
    expect([canInfluence('both'), canBeAffected('both')]).toEqual([true, true]);
    expect([canInfluence('influencer'), canBeAffected('influencer')]).toEqual([true, false]);
    expect([canInfluence('affected'), canBeAffected('affected')]).toEqual([false, true]);
    expect([canInfluence(null), canBeAffected(null)]).toEqual([false, false]);
  });

  it('sends the whole matrix of a relation under the relation version', async () => {
    const impact = { id: 'i1', projectId: 'p', influencer: { id: 'a', code: 'A', name: 'a', variability: 'variable' as const }, affected: { id: 'b', code: 'B', name: 'b', variability: 'variable' as const }, description: 'd', pairs: [], version: 3 };
    const done = gateway.setCompatibility(impact, [{ influencerVersionId: 'v1', affectedVersionId: 'w1' }]);
    const put = backend.expectOne('/api/v1/impacts/i1/compatibility');
    expect(put.request.headers.get('If-Match')).toBe('"3"');
    expect(put.request.body).toEqual({ pairs: [{ influencerVersionId: 'v1', affectedVersionId: 'w1' }] });
    put.flush(impact);
    await done;
  });

  it('previews a configuration and fills the lists a response leaves out', async () => {
    const done = gateway.resolve('p1', [{ nodeId: 'n1', versionId: 'v2' }], 3);
    const post = backend.expectOne('/api/v1/projects/p1/configurations/resolve');
    expect(post.request.body).toEqual({ selections: [{ nodeId: 'n1', versionId: 'v2' }], quantity: 3 });
    post.flush({ components: [], complete: true });
    const preview = await done;
    expect(preview.complete).toBe(true);
    expect(preview.requirements).toEqual([]);
    expect(preview.warnings).toEqual([]);
  });

  it('starts an order with the shortage acknowledgement and the order version', async () => {
    const order = { id: 'o1', version: 5, status: 'reserved' } as never;
    const done = gateway.start(order, true);
    const post = backend.expectOne('/api/v1/production-orders/o1/start');
    expect(post.request.headers.get('If-Match')).toBe('"5"');
    expect(post.request.body).toEqual({ acknowledgeShortage: true });
    post.flush({ id: 'o1', version: 6, status: 'in-production', serials: ['A104_1'] });
    const started = await done;
    expect(started.status).toBe('in-production');
    expect(started.serials).toEqual(['A104_1']);
    expect(started.reservations).toEqual([]);
  });

  it('lists units by state with paging', async () => {
    const done = gateway.units({ state: 'in-production', projectId: 'p1', page: 2, pageSize: 10 });
    const get = backend.expectOne((r) => r.url === '/api/v1/production/units');
    expect(get.request.params.get('state')).toBe('in-production');
    expect(get.request.params.get('page')).toBe('2');
    get.flush({ items: [], page: 2, pageSize: 10, total: 0 });
    expect((await done).total).toBe(0);
  });
});
