import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpProductionReportsGateway } from './production-reports.gateway';

describe('HttpProductionReportsGateway', () => {
  let gateway: HttpProductionReportsGateway;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    gateway = TestBed.inject(HttpProductionReportsGateway);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  const expectGet = (path: string) => {
    const request = backend.expectOne((r) => r.url === path);
    expect(request.request.method).toBe('GET');
    return { request, sent: Object.fromEntries(request.request.params.keys().map((k) => [k, request.request.params.get(k)])) };
  };

  it('reads the hierarchy and fills what the response leaves out', async () => {
    const result = gateway.hierarchy();
    expectGet('/api/v1/hierarchy').request.flush({
      company: { code: 'ATL', name: 'Atlas' },
      programs: [
        {
          id: 'g1',
          code: 'A',
          name: 'Prog',
          projects: [
            {
              id: 'p1',
              code: 'P1',
              name: 'Project',
              status: 'active',
              models: [{ id: 'm1', code: 'M', name: 'Model', units: { total: 2, planned: 1, inProduction: 1, testing: 0, delivered: 0 } }],
            },
          ],
        },
      ],
    });
    const report = await result;
    expect(report.company.code).toBe('ATL');
    expect(report.programs[0].projects[0].models[0].units.inProduction).toBe(1);
    expect(report.unassignedProjects).toEqual([]);
  });

  it('sends only the filters that are set to the schedule', async () => {
    const some = gateway.schedule({ projectId: 'p1', from: null, to: '2026-12-31' });
    const first = expectGet('/api/v1/production/schedule');
    expect(first.sent).toEqual({ projectId: 'p1', to: '2026-12-31' });
    first.request.flush([]);
    expect(await some).toEqual([]);

    const none = gateway.schedule({});
    const second = expectGet('/api/v1/production/schedule');
    expect(second.sent).toEqual({});
    second.request.flush(null);
    expect(await none).toEqual([]);
  });

  it('sends the project and the state to the pool and keeps the counters', async () => {
    const result = gateway.pool({ projectId: 'p1', state: 'late' });
    const { request, sent } = expectGet('/api/v1/production/pool');
    expect(sent).toEqual({ projectId: 'p1', state: 'late' });
    request.flush({ counts: { all: 5, unplanned: 1, running: 2, late: 1, done: 1 }, items: [{ nodeId: 'n1', state: 'late' }] });
    const report = await result;
    expect(report.counts.all).toBe(5);
    expect(report.items).toHaveLength(1);
  });
});
