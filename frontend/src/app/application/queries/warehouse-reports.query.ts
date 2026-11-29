import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { EntityId } from '@domain/models';
import { AlertKind, InventoryAlert, WarehouseSummary } from '@domain/ports/inventory-reports.gateway';
import { InventoryReportsStore } from '../state/inventory-reports.store';
import { WarehouseStore } from '../state/warehouse.store';

export interface WarehouseAlert {
  readonly id: string;
  readonly tone: 'danger' | 'warning' | 'info';
  readonly icon: string;
  readonly title: string;
  readonly text: string;
  readonly link: string;
}

const ICONS: Record<AlertKind, string> = {
  'stock-empty': 'alert',
  'stock-low': 'alert',
  'stock-over': 'layers',
  expired: 'clock',
  expiring: 'clock',
  'requisition-overdue': 'inbox',
};

/** What the dashboard screens show: the server's dashboard (totals, warehouse summaries, alerts) shaped for the templates. */
@Injectable({ providedIn: 'root' })
export class WarehouseReportsQuery {
  private readonly store = inject(InventoryReportsStore);
  private readonly warehouses = inject(WarehouseStore);

  readonly report = this.store.dashboard;
  readonly loading = this.store.dashboard.loading;

  /** A screen starts to show the dashboard: reads it now and again when the inventory changes, until the screen is destroyed. Call it in the constructor. */
  watch(): void {
    const dashboard = this.store.dashboard;
    dashboard.attach();
    void dashboard.load();
    inject(DestroyRef).onDestroy(() => dashboard.detach());
  }

  readonly totals = computed(() => this.report.data()?.totals);

  /** Movement counts over the last 30 days and stock value per warehouse (including sub-warehouses). */
  readonly summaries = computed(() => new Map<EntityId, WarehouseSummary>((this.report.data()?.warehouses ?? []).map((s) => [s.id, s])));

  /** Movement counts over the last 30 days across every warehouse: a root warehouse's summary already includes its sub-warehouses. */
  readonly flow = computed(() => {
    const roots = new Set(this.warehouses.all().filter((w) => !w.parentId).map((w) => w.id));
    let inCount = 0;
    let outCount = 0;
    for (const summary of this.summaries().values()) {
      if (!roots.has(summary.id)) continue;
      inCount += summary.inCount;
      outCount += summary.outCount;
    }
    return { inCount, outCount };
  });

  readonly alerts = computed<WarehouseAlert[]>(() => (this.report.data()?.alerts ?? []).map((alert, index) => this.toAlert(alert, index)));

  /** Counted by the server over every alert, so they can be larger than the list. */
  readonly alertCounts = computed(() => {
    const counts = this.report.data()?.alertCounts ?? { danger: 0, warning: 0, info: 0 };
    return { ...counts, all: counts.danger + counts.warning + counts.info };
  });

  private toAlert(alert: InventoryAlert, index: number): WarehouseAlert {
    return {
      id: `${alert.kind}-${alert.materialId ?? alert.requisitionId ?? ''}-${index}`,
      tone: alert.tone,
      icon: ICONS[alert.kind],
      title: alert.title,
      text: alert.text,
      link: alert.materialId ? `/warehouse/items/${alert.materialId}` : '/warehouse/movements',
    };
  }
}
