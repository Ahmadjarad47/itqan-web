import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { WarehouseReportsQuery } from '@application/queries/warehouse-reports.query';
import { InventoryStore } from '@application/state/inventory.store';
import { PagedQuery } from '@application/state/paged-query';
import { EmployeeStore } from '@application/state/organization.store';
import { CatalogOptionStore, WarehouseStore } from '@application/state/warehouse.store';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, Shelf, UNIT_LABELS } from '@domain/models';
import { ShelfUsage, WarehouseStockFilter, WarehouseStockRow } from '@domain/ports/warehouse-stock';
import { MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { MovementLog } from '../shared/movement-log';
import { WarehouseFormDialog } from '../shared/warehouse-form-dialog';
import { WarehouseReports } from '../shared/warehouse-reports';

type Tab = 'items' | 'shelves' | 'movements' | 'reports';

/** One warehouse: shelves, items with their quantities, movement log and reports. */
@Component({
  selector: 'app-warehouse-detail-page',
  imports: [ArCountPipe, RouterLink, CanDirective, PageHeader, StatCard, Icon, Modal, EmptyState, MoneyPipe, NumPipe, MovementLog, WarehouseReports, WarehouseFormDialog, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './warehouse-detail-page.html',
  styleUrls: ['../shared/warehouse-common.scss', './warehouse-detail-page.scss'],
})
export class WarehouseDetailPage {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly inventory = inject(InventoryStore);
  private readonly reports = inject(WarehouseReportsQuery);
  protected readonly warehouses = inject(WarehouseStore);
  protected readonly employees = inject(EmployeeStore);
  protected readonly options = inject(CatalogOptionStore);

  readonly warehouseId = input.required<string>();

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly tab = signal<Tab>('items');
  protected readonly editing = signal(false);
  protected readonly addingChild = signal(false);

  protected readonly shelfOpen = signal(false);
  protected readonly shelfEditing = signal<Shelf | null>(null);
  protected readonly shelfCode = signal('');
  protected readonly shelfName = signal('');
  protected readonly rangePrefix = signal('');
  protected readonly rangeCount = signal(5);

  protected readonly warehouse = computed(() => this.warehouses.find(this.warehouseId()));
  protected readonly parent = computed(() => this.warehouses.find(this.warehouse()?.parentId));
  protected readonly children = computed(() => this.warehouses.children(this.warehouseId()));
  protected readonly manager = computed(() => this.employees.find(this.warehouse()?.managerId));
  protected readonly summary = computed(() => this.reports.summaries().get(this.warehouseId()));

  /** What is stored here as the server filters and pages it: one row per card and place. */
  protected readonly stock = new PagedQuery<WarehouseStockFilter & { warehouseId: EntityId }, WarehouseStockRow>(
    { warehouseId: '', includeChildren: true, shelfId: '', q: '' },
    50,
    async (filter, page, size) => {
      const result = await this.warehouses.stockPage(filter.warehouseId, filter, page, size);
      // A late reply to an older filter must not replace the value of the shown one.
      if (filter === this.stock.filter()) this.stockValue.set(result.stockValue);
      return result;
    },
  );
  /** The value of every matching row, on all pages. */
  protected readonly stockValue = signal(0);

  /** Null until the server answers, and again when it cannot be read. */
  private readonly usage = signal<readonly ShelfUsage[] | null>(null);
  protected readonly usageKnown = computed(() => this.usage() !== null);
  protected readonly shelfStats = computed(() => new Map((this.usage() ?? []).map((u) => [u.shelfId, u] as const)));

  constructor() {
    this.reports.watch();

    // Opening a warehouse (this screen is reused from one to another) reads its first page at once.
    effect(() => {
      const warehouseId = this.warehouseId();
      untracked(() => {
        this.stockValue.set(0);
        this.usage.set(null);
        this.stock.patch({ warehouseId, shelfId: '', q: '' });
        void this.readUsage(warehouseId);
      });
    });

    // Whenever the inventory changes (here or by someone else) the shown page and the shelves are read again, at most once a second.
    let seen: number | undefined;
    effect((onCleanup) => {
      const revision = this.inventory.revision();
      if (seen === undefined) {
        seen = revision;
        return;
      }
      const timer = setTimeout(
        () =>
          untracked(() => {
            seen = revision;
            void this.stock.reload();
            void this.readUsage(this.warehouseId());
          }),
        1000,
      );
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.stock.destroy());
  }

  private async readUsage(warehouseId: EntityId): Promise<void> {
    const usage = await this.warehouses.shelfUsage(warehouseId).catch(() => null);
    if (warehouseId === this.warehouseId()) this.usage.set(usage);
  }

  protected openShelf(shelf: Shelf | null = null): void {
    this.shelfEditing.set(shelf);
    this.shelfCode.set(shelf?.code ?? '');
    this.shelfName.set(shelf?.name ?? '');
    this.rangePrefix.set(this.warehouse()?.shelves[0]?.code.split('-')[0] ?? '');
    this.shelfOpen.set(true);
  }

  protected shelfCodeTaken(): boolean {
    const code = this.shelfCode().trim().toUpperCase();
    return !!this.warehouse()?.shelves.some((s) => s.id !== this.shelfEditing()?.id && s.code.toUpperCase() === code);
  }

  protected saveShelf(): void {
    const code = this.shelfCode().trim().toUpperCase();
    if (!code || this.shelfCodeTaken()) return;
    const editing = this.shelfEditing();
    if (editing) this.warehouses.updateShelf(this.warehouseId(), editing.id, { code, name: this.shelfName().trim() });
    else this.warehouses.addShelf(this.warehouseId(), { code, name: this.shelfName().trim() });
    this.toast.success(editing ? 'تم تعديل الرف' : 'تمت إضافة الرف', code);
    this.shelfOpen.set(false);
  }

  protected addRange(): void {
    const prefix = this.rangePrefix().trim().toUpperCase();
    const count = Math.floor(this.rangeCount());
    if (!prefix || count <= 0) return;
    this.warehouses.addShelfRange(this.warehouseId(), prefix, Math.min(count, 200));
    this.toast.success('تم ترميز الرفوف', `${count} رف بالبادئة ${prefix}`);
    this.shelfOpen.set(false);
  }

  protected async removeShelf(shelf: Shelf): Promise<void> {
    if (this.shelfStats().get(shelf.id)?.quantity) {
      this.toast.warning('لا يمكن حذف الرف', 'يحتوي الرف على كميات؛ انقلها أولاً');
      return;
    }
    const ok = await this.confirm.ask({ title: 'حذف الرف', message: `حذف الرف ${shelf.code}؟`, confirmLabel: 'حذف', danger: true });
    if (ok) this.warehouses.removeShelf(this.warehouseId(), shelf.id);
  }

  protected async removeWarehouse(): Promise<void> {
    const w = this.warehouse();
    if (!w) return;
    const ok = await this.confirm.ask({
      title: 'حذف المستودع',
      message: `سيتم حذف «${w.name}» ورفوفه، وتنتقل المستودعات التابعة له إلى المستوى الأعلى.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!ok) return;
    // The server refuses a warehouse that holds stock or has movements; the store then shows why and keeps it.
    if (!(await this.warehouses.remove(w.id))) return;
    this.toast.success('تم حذف المستودع', w.name);
    void this.router.navigate(['/warehouse/dashboard']);
  }
}
