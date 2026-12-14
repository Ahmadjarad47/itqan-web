import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DataCoverage } from '@core/data/data-coverage';
import { DashboardAnalytics } from '@domain/ports/overview.gateway';
import { provideInfrastructure } from '@infrastructure/provide-infrastructure';
import { OverviewStore } from '../state/overview.store';
import { DashboardQuery } from './dashboard.query';
import { NotificationsQuery } from './notifications.query';

const trend = (series: number[], previous = 0) => ({ series, previous, total: series.reduce((a, b) => a + b, 0) });

const FIGURES: DashboardAnalytics = {
  range: 7,
  bucketDays: 1,
  from: '2026-11-27',
  to: '2026-12-03',
  generatedAt: '2026-12-03T08:00:00Z',
  kpis: [{ key: 'purchases.received', value: 6, previous: 4, deltaPercent: 50, series: [1, 0, 0, 2, 0, 3, 0] }],
  projects: { total: 503, active: 252, byStatus: [100, 252, 51, 100] },
  components: { total: 12_000, make: 7_000, buy: 4_000, assemble: 0, undecided: 497 },
  purchases: {
    open: 90_000,
    late: 120,
    opened: trend([0, 1, 0, 0, 0, 0, 2]),
    received: trend([1, 0, 0, 2, 0, 3, 0], 4),
    stages: [10, 0, 0, 0, 0, 0, 0, 0, 0, 5, 40],
    mostLate: [],
    spend: null,
  },
  operations: { running: 13, late: 5, byLocation: [10, 2, 6], completed: trend([0, 0, 0, 0, 0, 0, 1]), upcoming: [], mostLate: [] },
  tasks: null,
  stock: null,
};

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('figures computed by the server', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideInfrastructure(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  it('shows the dashboard as the server counted it, even when the lists are held only partly', async () => {
    const query = TestBed.inject(DashboardQuery);
    TestBed.inject(DataCoverage).report('purchases', 1000, 100_024);

    void query.report.load(7);
    await settle();
    http.expectOne('/api/v1/dashboard/analytics?range=7').flush(FIGURES);
    await settle();

    expect(query.figures()).toEqual(FIGURES);
    expect(query.purchaseFunnel()?.map((s) => s.count)).toEqual(FIGURES.purchases!.stages);
    expect(query.kpis().get('purchases.received')?.deltaPercent).toBe(50);
    expect(query.kpis().has('tasks.completed')).toBe(false);
    expect(query.labels()).toHaveLength(7);
    expect(query.locationSlices()?.map((s) => s.value)).toEqual([10, 2, 6]);
    expect(query.taskSeries()).toBeNull();
    expect(query.spendSeries()).toBeNull();
    expect(query.attentionCount()).toBe(125);
  });

  it('reads another period when the range changes and refuses one the server does not offer', () => {
    const query = TestBed.inject(DashboardQuery);

    query.setRange(90);
    query.setRange(15 as never);

    expect(query.range()).toBe(90);
  });

  it('has no figure, and no zero, before the server answers', () => {
    const query = TestBed.inject(DashboardQuery);

    expect(query.figures()).toBeUndefined();
    expect(query.purchaseFunnel()).toBeNull();
  });

  it('counts every alert on the bell and links each one to its screen', async () => {
    const query = TestBed.inject(NotificationsQuery);
    const report = TestBed.inject(OverviewStore).notifications;

    void report.load();
    await settle();
    http.expectOne('/api/v1/notifications').flush({
      total: 320,
      items: [{ kind: 'operation-late', id: 'op1', targetId: 'node1', title: 't', text: 'x' }],
    });
    await settle();

    expect(query.total()).toBe(320);
    expect(query.items().map((n) => n.link)).toEqual(['/production/routing/node1']);
  });

  it('sends what-if prices in a calculation of their own, leaving the saved figures alone', async () => {
    const store = TestBed.inject(OverviewStore);
    const simulation = store.simulation();

    void simulation.load({ projectId: 'p1', prices: [{ materialId: 'm1', unitCost: 99 }] });
    await settle();
    const request = http.expectOne('/api/v1/projects/p1/costing/simulate');
    request.flush({ projectId: 'p1', unitCost: 500 });
    await settle();

    expect(request.request.body).toEqual({ materialPrices: [{ materialId: 'm1', unitCost: 99 }] });
    expect(store.costing.data()).toBeUndefined();
    expect(simulation.data()?.unitCost).toBe(500);
  });
});
