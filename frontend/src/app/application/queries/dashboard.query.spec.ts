import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DataCoverage } from '@core/data/data-coverage';
import { provideInfrastructure } from '@infrastructure/provide-infrastructure';
import { DashboardQuery } from './dashboard.query';

/** A figure computed from a partly loaded list is wrong, so the dashboard must not show it. */
describe('DashboardQuery on partly loaded data', () => {
  let query: DashboardQuery;
  let coverage: DataCoverage;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideInfrastructure()] });
    query = TestBed.inject(DashboardQuery);
    coverage = TestBed.inject(DataCoverage);
  });

  it('shows every figure when everything is loaded', () => {
    expect(Object.values(query.kpis()).every((value) => value !== null)).toBe(true);
    expect(query.purchaseFunnel()).not.toBeNull();
    expect(query.sourcingSplit()).not.toBeNull();
    expect(query.upcomingOperations()).not.toBeNull();
  });

  it('hides only what is computed from the partial list', () => {
    coverage.report('purchases', 1000, 100_024);

    const kpis = query.kpis();

    expect([kpis.openPurchases, kpis.delayedPurchases]).toEqual([null, null]);
    expect(query.purchaseFunnel()).toBeNull();
    expect(kpis.activeProjects).toBe(0);
    expect(kpis.components).toBe(0);
    expect(query.sourcingSplit()).not.toBeNull();
  });

  it('hides the component figures when the product trees are partial', () => {
    coverage.report('bom', 20, 503);

    expect(query.kpis().components).toBeNull();
    expect(query.sourcingSplit()).toBeNull();
  });

  it('hides the operation figures when routes or tasks are partial', () => {
    coverage.report('operations', 50, 900);
    coverage.report('tasks', 1000, 42_011);

    const kpis = query.kpis();

    expect([kpis.runningOps, kpis.lateOps, kpis.activeTasks, kpis.pendingTasks]).toEqual([null, null, null, null]);
    expect(query.upcomingOperations()).toBeNull();
  });
});
