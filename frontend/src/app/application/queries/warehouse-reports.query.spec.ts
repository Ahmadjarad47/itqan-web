import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { InventoryDashboard } from '@domain/ports/inventory-reports.gateway';
import { InventoryReportsStore } from '../state/inventory-reports.store';
import { WarehouseStore } from '../state/warehouse.store';
import { WarehouseReportsQuery } from './warehouse-reports.query';

const summary = (id: string, inCount: number, outCount: number) => ({ id, code: id, name: id, items: 1, quantity: 1, value: 1, inCount, outCount, inQuantity: 0, outQuantity: 0 });

describe('WarehouseReportsQuery', () => {
  const data = signal<InventoryDashboard | undefined>(undefined);
  let query: WarehouseReportsQuery;

  beforeEach(() => {
    data.set(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryReportsStore, useValue: { dashboard: { data, loading: signal(false) } } },
        { provide: WarehouseStore, useValue: { all: () => [{ id: 'root' }, { id: 'child', parentId: 'root' }, { id: 'other' }] } },
      ],
    });
    query = TestBed.inject(WarehouseReportsQuery);
  });

  it('is empty until the server answers', () => {
    expect(query.alerts()).toEqual([]);
    expect(query.summaries().size).toBe(0);
    expect(query.flow()).toEqual({ inCount: 0, outCount: 0 });
  });

  it('shapes the alerts for the screen: icon by kind, link to the card or to the requisitions', () => {
    data.set({
      totals: {} as never,
      warehouses: [],
      alertCounts: { danger: 40, warning: 1, info: 0 },
      alerts: [
        { kind: 'stock-empty', tone: 'danger', title: 'نفد المخزون', text: 'صاج — 0 / 10', materialId: 'm1', requisitionId: null },
        { kind: 'expiring', tone: 'warning', title: 'تنتهي صلاحيته خلال 5 يوم', text: 'غراء — 2', materialId: 'm2', requisitionId: null },
        { kind: 'requisition-overdue', tone: 'danger', title: 'طلب احتياج متأخر R-1', text: 'موعد التسليم 2026-11-01', materialId: null, requisitionId: 'r1' },
      ],
    });
    const alerts = query.alerts();
    expect(alerts.map((a) => [a.icon, a.link, a.tone])).toEqual([
      ['alert', '/warehouse/items/m1', 'danger'],
      ['clock', '/warehouse/items/m2', 'warning'],
      ['inbox', '/warehouse/movements', 'danger'],
    ]);
    expect(new Set(alerts.map((a) => a.id)).size).toBe(3);
  });

  it("takes the alert counts from the server, which counts more than it sends", () => {
    expect(query.alertCounts()).toEqual({ danger: 0, warning: 0, info: 0, all: 0 });
    data.set({ totals: {} as never, warehouses: [], alerts: [], alertCounts: { danger: 300, warning: 20, info: 4 } });
    expect(query.alertCounts()).toEqual({ danger: 300, warning: 20, info: 4, all: 324 });
  });

  it('adds the root warehouses only (their summaries already include the sub-warehouses)', () => {
    data.set({ totals: {} as never, alerts: [], alertCounts: { danger: 0, warning: 0, info: 0 }, warehouses: [summary('root', 5, 2), summary('child', 3, 1), summary('other', 1, 1)] });
    expect(query.flow()).toEqual({ inCount: 6, outCount: 3 });
    expect(query.summaries().get('child')?.inCount).toBe(3);
  });
});
