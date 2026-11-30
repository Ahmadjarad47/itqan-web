import { TestBed } from '@angular/core/testing';
import { ToastService } from '@core/feedback/toast.service';
import { PoolQuery, PoolReport, ProductionReportsGateway, ScheduleItem, ScheduleQuery } from '@domain/ports/production-reports.gateway';
import { ProductionReportsStore, REPORT_DEBOUNCE_MS } from './production-reports.store';
import { ReportsRevision } from './reports-revision';

const emptyPool = (all = 0): PoolReport => ({ counts: { all, unplanned: 0, running: all, late: 0, done: 0 }, items: [], page: 1, pageSize: 25, total: all, totals: { components: all, operations: 0, plannedHours: 0, externalOperations: 0 } });
const bar = (id: string): ScheduleItem => ({
  operationId: id,
  nodeId: 'n1',
  nodeLevel: 1,
  nodeCode: '1.1',
  nodeName: 'Frame',
  projectId: 'p1',
  projectCode: 'P1',
  sequence: 1,
  name: 'Cut',
  location: 'internal',
  executor: 'CNC',
  workstationId: null,
  earliestStart: '2026-11-01',
  latestFinish: '2026-11-05',
  progressPercent: 40,
  completed: false,
  late: false,
  qcStatus: 'pending',
});

describe('ProductionReportsStore', () => {
  let store: ProductionReportsStore;
  let revision: ReportsRevision;
  let toast: ToastService;
  const scheduleCalls: ScheduleQuery[] = [];
  const poolCalls: PoolQuery[] = [];
  let hierarchyCalls = 0;
  let scheduleAnswer: () => Promise<readonly ScheduleItem[]>;

  const flush = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    scheduleCalls.length = 0;
    poolCalls.length = 0;
    hierarchyCalls = 0;
    scheduleAnswer = async () => [bar('o1')];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ProductionReportsGateway,
          useValue: {
            hierarchy: async () => (hierarchyCalls++, { company: { code: 'C', name: 'Co' }, programs: [], unassignedProjects: [] }),
            schedule: (q: ScheduleQuery) => (scheduleCalls.push(q), scheduleAnswer()),
            pool: async (q: PoolQuery) => (poolCalls.push(q), emptyPool(poolCalls.length)),
          },
        },
      ],
    });
    store = TestBed.inject(ProductionReportsStore);
    revision = TestBed.inject(ReportsRevision);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => vi.useRealTimers());

  it('reads nothing while no screen is open', async () => {
    revision.bump();
    await flush();
    await vi.advanceTimersByTimeAsync(REPORT_DEBOUNCE_MS * 2);
    expect(hierarchyCalls + scheduleCalls.length + poolCalls.length).toBe(0);
  });

  it('reads at once when a screen opens or its filter changes', async () => {
    store.watchSchedule({ projectId: null });
    await flush();
    expect(scheduleCalls).toEqual([{ projectId: null }]);
    expect(store.schedule.data()?.[0].operationId).toBe('o1');
    expect(store.schedule.loading()).toBe(false);

    store.watchSchedule({ projectId: 'p1' });
    await flush();
    expect(scheduleCalls).toEqual([{ projectId: null }, { projectId: 'p1' }]);
  });

  it('reads again once, 400 ms after the last change of the revision', async () => {
    store.watchHierarchy(true);
    await flush();
    expect(hierarchyCalls).toBe(1);

    revision.bump();
    await flush();
    await vi.advanceTimersByTimeAsync(300);
    revision.bump();
    await flush();
    await vi.advanceTimersByTimeAsync(300);
    expect(hierarchyCalls).toBe(1);
    await vi.advanceTimersByTimeAsync(REPORT_DEBOUNCE_MS);
    expect(hierarchyCalls).toBe(2);
  });

  it('stops reading when the screen closes', async () => {
    store.watchHierarchy(true);
    await flush();
    revision.bump();
    await flush();
    store.watchHierarchy(false);
    await flush();
    await vi.advanceTimersByTimeAsync(REPORT_DEBOUNCE_MS * 2);
    expect(hierarchyCalls).toBe(1);
  });

  it('shows the server message, keeps the last good data and tells the user', async () => {
    store.watchSchedule({});
    await flush();
    scheduleAnswer = () => Promise.reject(new Error('لا تملك الصلاحية'));
    revision.bump();
    await flush();
    await vi.advanceTimersByTimeAsync(REPORT_DEBOUNCE_MS);
    expect(store.schedule.error()).toBe('لا تملك الصلاحية');
    expect(store.schedule.data()).toHaveLength(1);
    expect(toast.toasts().at(-1)?.message).toBe('لا تملك الصلاحية');

    scheduleAnswer = async () => [bar('o2')];
    await store.schedule.reload();
    expect(store.schedule.error()).toBeNull();
    expect(store.schedule.data()?.[0].operationId).toBe('o2');
  });

  it('drops an answer that a newer read overtook', async () => {
    let release!: (items: readonly ScheduleItem[]) => void;
    scheduleAnswer = () => new Promise((resolve) => (release = resolve));
    store.watchSchedule({ projectId: 'a' });
    await flush();
    const slow = release;
    scheduleAnswer = async () => [bar('new')];
    store.watchSchedule({ projectId: 'b' });
    await flush();
    slow([bar('old')]);
    await flush();
    expect(store.schedule.data()?.[0].operationId).toBe('new');
  });

  it('reads the pool with its filters, and the unfiltered totals only while a project is chosen', async () => {
    store.watchPool({ projectId: null, state: null });
    await flush();
    expect(poolCalls).toEqual([{ projectId: null, state: null }]);

    store.watchPool({ projectId: 'p1', state: 'late' });
    await flush();
    expect(poolCalls).toEqual([{ projectId: null, state: null }, { projectId: 'p1', state: 'late' }, { pageSize: 1 }]);
    expect(store.poolTotals.data()).not.toBeNull();
  });
});
