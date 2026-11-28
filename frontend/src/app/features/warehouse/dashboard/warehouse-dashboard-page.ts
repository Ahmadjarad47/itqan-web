import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { WarehouseReportsQuery } from '@application/queries/warehouse-reports.query';
import { InventoryStore } from '@application/state/inventory.store';
import { EmployeeStore } from '@application/state/organization.store';
import { WarehouseStore } from '@application/state/warehouse.store';
import { WarehouseUseCase } from '@application/use-cases/warehouse.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { EntityId, Warehouse } from '@domain/models';
import { WarehouseSummary } from '@domain/ports/inventory-reports.gateway';
import { MoneyPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { MovementLog } from '../shared/movement-log';
import { WarehouseFormDialog } from '../shared/warehouse-form-dialog';
import { WarehouseReports } from '../shared/warehouse-reports';

/** Screen 1 — dashboard of every warehouse, their movements, alerts and reports. */
@Component({
  selector: 'app-warehouse-dashboard-page',
  imports: [RouterLink, CanDirective, PageHeader, StatCard, Icon, EmptyState, MoneyPipe, MovementLog, WarehouseReports, WarehouseFormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './warehouse-dashboard-page.html',
  styleUrls: ['../shared/warehouse-common.scss', './warehouse-dashboard-page.scss'],
})
export class WarehouseDashboardPage {
  private readonly router = inject(Router);
  private readonly inventory = inject(InventoryStore);
  private readonly reports = inject(WarehouseReportsQuery);
  private readonly flows = inject(WarehouseUseCase);
  protected readonly warehouses = inject(WarehouseStore);
  protected readonly employees = inject(EmployeeStore);

  protected readonly creating = signal(false);
  protected readonly parentForNew = signal<EntityId | null>(null);
  protected readonly alertFilter = signal<'all' | 'danger' | 'warning' | 'info'>('all');

  protected readonly summaries = this.reports.summaries;
  /** True while the first read of the server's dashboard is on its way. */
  protected readonly loading = computed(() => this.reports.loading() && !this.reports.report.data());

  constructor() {
    this.reports.watch();
  }

  protected readonly cards = computed(() => {
    const summaries = this.summaries();
    const maxMoves = Math.max(1, ...[...summaries.values()].map((s) => s.inCount + s.outCount));
    return this.warehouses.tree().map((row) => {
      const summary = summaries.get(row.warehouse.id) ?? emptySummary(row.warehouse);
      return {
        ...row,
        summary,
        manager: this.employees.find(row.warehouse.managerId),
        children: this.warehouses.children(row.warehouse.id).length,
        inRatio: (summary.inCount / maxMoves) * 100,
        outRatio: (summary.outCount / maxMoves) * 100,
      };
    });
  });

  protected readonly totals = computed(() => {
    const server = this.reports.totals();
    const flow = this.reports.flow();
    return {
      warehouses: this.warehouses.all().length,
      shelves: this.warehouses.all().reduce((s, w) => s + w.shelves.length, 0),
      value: server?.stockValue ?? 0,
      // The server's totals count every card; the screen shows only the cards that have stock.
      items: this.inventory.all().filter((m) => m.stock > 0).length,
      inCount: flow.inCount,
      outCount: flow.outCount,
      openRequisitions: server?.openRequisitions ?? 0,
      awaitingReceipt: this.flows.awaitingReceipt().filter((r) => r.materialId).length,
    };
  });

  protected readonly alerts = computed(() => {
    const filter = this.alertFilter();
    return this.reports.alerts().filter((a) => filter === 'all' || a.tone === filter);
  });

  protected readonly alertCounts = computed(() => {
    const all = this.reports.alerts();
    return {
      all: all.length,
      danger: all.filter((a) => a.tone === 'danger').length,
      warning: all.filter((a) => a.tone === 'warning').length,
      info: all.filter((a) => a.tone === 'info').length,
    };
  });

  protected openCreate(parentId: EntityId | null = null): void {
    this.parentForNew.set(parentId);
    this.creating.set(true);
  }

  protected open(warehouse: Warehouse): void {
    void this.router.navigate(['/warehouse/sites', warehouse.id]);
  }
}

/** A warehouse the server's dashboard does not list yet (just created): nothing on hand, no movements. */
function emptySummary(warehouse: Warehouse): WarehouseSummary {
  return { id: warehouse.id, code: warehouse.code, name: warehouse.name, items: 0, quantity: 0, value: 0, inCount: 0, outCount: 0, inQuantity: 0, outQuantity: 0 };
}
