import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ToastService } from '@core/feedback/toast.service';
import { InventoryDashboard, InventoryReportsGateway, MaterialLedger, StagnantItem } from '@domain/ports/inventory-reports.gateway';
import { InventoryReportsStore, Report, REPORT_REFRESH_DELAY_MS } from './inventory-reports.store';
import { InventoryStore } from './inventory.store';

const item = (id: string) => ({ materialId: id, code: id.toUpperCase(), name: `item ${id}`, unit: 'pcs' as const });
const stagnantRow = (id: string): StagnantItem => ({ item: item(id), quantity: 3, value: 30, lastOut: null, idleDays: 70 });
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

describe('Report', () => {
  const failures: string[] = [];
  beforeEach(() => (failures.length = 0));

  it('keeps the rows, the loading flag and the server message', async () => {
    const answers = [Promise.resolve(['a']), Promise.reject(new Error('لا تملك الصلاحية'))];
    const report = new Report<string, string[]>(() => answers.shift()!, (m) => failures.push(m));
    const first = report.load('x');
    expect(report.loading()).toBe(true);
    await first;
    expect(report.data()).toEqual(['a']);
    expect(report.loading()).toBe(false);

    await report.load('x');
    expect(report.error()).toBe('لا تملك الصلاحية');
    expect(failures).toEqual(['لا تملك الصلاحية']);
    expect(report.data()).toEqual(['a']);
  });

  it('drops a reply that a newer read overtook, and the old answer when the parameters change', async () => {
    const slow = deferred<string[]>();
    const fast = deferred<string[]>();
    const calls = [slow, fast];
    const report = new Report<string, string[]>(() => calls.shift()!.promise, () => undefined);
    const older = report.load('one');
    const newer = report.load('two');
    expect(report.data()).toBeUndefined();
    fast.resolve(['two']);
    await newer;
    slow.resolve(['one']);
    await older;
    expect(report.data()).toEqual(['two']);
  });

  it('is read again only while a screen uses it', async () => {
    let reads = 0;
    const report = new Report<void, number>(async () => ++reads, () => undefined);
    await report.load();
    await report.reload();
    expect(reads).toBe(1);

    report.attach();
    await report.reload();
    expect(reads).toBe(2);

    report.detach();
    await report.reload();
    expect(reads).toBe(2);
  });
});

describe('InventoryReportsStore', () => {
  const revision = signal(0);
  const calls: string[] = [];
  let gateway: Partial<InventoryReportsGateway>;
  let store: InventoryReportsStore;
  const toasts: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    revision.set(0);
    calls.length = 0;
    toasts.length = 0;
    gateway = {
      stagnant: async (warehouseId, days) => {
        calls.push(`stagnant:${warehouseId}:${days}`);
        return [stagnantRow('m1')];
      },
      dashboard: async () => ({ totals: {}, warehouses: [], alerts: [] }) as unknown as InventoryDashboard,
      ledger: async (id) => {
        calls.push(`ledger:${id}`);
        return { materialId: id, rows: [], lots: [] } as unknown as MaterialLedger;
      },
      similar: async () => [{ id: 'm9', code: 'RAW-9', name: 'صاج', score: 0.8 }],
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryReportsGateway, useFactory: () => gateway },
        { provide: InventoryStore, useValue: { revision } },
        { provide: ToastService, useValue: { error: (title: string, message: string) => toasts.push(`${title}: ${message}`) } },
      ],
    });
    store = TestBed.inject(InventoryReportsStore);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  it('reads the open reports again once, after the inventory stopped changing', async () => {
    store.stagnant.attach();
    await store.stagnant.load({ warehouseId: 'w1', days: 60 });
    expect(calls).toEqual(['stagnant:w1:60']);

    for (let i = 0; i < 3; i++) {
      revision.update((n) => n + 1);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(REPORT_REFRESH_DELAY_MS / 4);
    }
    expect(calls).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(REPORT_REFRESH_DELAY_MS);
    expect(calls).toEqual(['stagnant:w1:60', 'stagnant:w1:60']);
    expect(store.stagnant.data()).toEqual([stagnantRow('m1')]);
  });

  it('does not read a report nobody uses, and loads the ledger of the open card', async () => {
    await store.ledger.load('m1');
    revision.update((n) => n + 1);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(REPORT_REFRESH_DELAY_MS * 2);
    expect(calls).toEqual(['ledger:m1']);

    store.ledger.attach();
    revision.update((n) => n + 1);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(REPORT_REFRESH_DELAY_MS * 2);
    expect(calls).toEqual(['ledger:m1', 'ledger:m1']);
    expect(store.ledger.data()?.materialId).toBe('m1');
  });

  it('tells the user what the server said when a report cannot be read', async () => {
    gateway.stagnant = async () => {
      throw new Error('انتهت الجلسة');
    };
    await store.stagnant.load({ warehouseId: null, days: 60 });
    expect(toasts).toEqual(['تعذّر تحميل العناصر الراكدة: انتهت الجلسة']);
    expect(store.stagnant.error()).toBe('انتهت الجلسة');
  });

  it('keeps a search per text', async () => {
    const search = store.similarSearch();
    await search.load('صاج');
    expect(search.data()?.[0].code).toBe('RAW-9');
    search.clear();
    expect(search.data()).toBeUndefined();
  });
});
