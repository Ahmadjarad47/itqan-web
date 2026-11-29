import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, OnInit, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InventoryStore } from '@application/state/inventory.store';
import { PagedQuery } from '@application/state/paged-query';
import { WarehouseStore } from '@application/state/warehouse.store';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, MOVEMENT_LABELS, RECEIPT_SOURCE_LABELS, StockMovementType, UNIT_LABELS } from '@domain/models';
import { MovementFilter, MovementGroup, MovementGrouping, MovementRow } from '@domain/ports/stock-movements';
import { movementDate } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Pager } from '../../../shared/ui/pager/pager';
import { downloadCsv } from './csv';
import { readAllPages } from './export-pages';

type Direction = 'all' | 'in' | 'out' | 'transfer';
type View = 'list' | Exclude<MovementGrouping, 'document'>;

interface LogFilter {
  readonly direction: Direction;
  readonly type: StockMovementType | '';
  readonly from: string;
  readonly to: string;
  readonly q: string;
  readonly view: View;
}

const NO_FILTER = { direction: 'all', type: '', from: '', to: '', q: '' } as const;

/**
 * Filterable stock-movement log («آخر 10 حركات» with several display modes). The server filters, pages and adds up the
 * whole ledger; this component only shows the page it was given.
 */
@Component({
  selector: 'app-movement-log',
  imports: [RouterLink, Icon, EmptyState, NumPipe, MoneyPipe, ArDatePipe, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './movement-log.html',
  styleUrls: ['./warehouse-common.scss', './movement-log.scss'],
})
export class MovementLog implements OnInit {
  private readonly inventory = inject(InventoryStore);
  private readonly toast = inject(ToastService);
  protected readonly warehouses = inject(WarehouseStore);

  /** Null shows every warehouse; otherwise the warehouse and its sub-warehouses. */
  readonly warehouseId = input<EntityId | null>(null);
  readonly limit = input(10);
  readonly heading = input('آخر الحركات');

  protected readonly movementLabels = MOVEMENT_LABELS;
  protected readonly sourceLabels = RECEIPT_SOURCE_LABELS;
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly types = Object.keys(MOVEMENT_LABELS) as StockMovementType[];
  protected readonly exporting = signal(false);

  protected list!: PagedQuery<LogFilter, MovementRow>;
  protected groups!: PagedQuery<LogFilter, MovementGroup>;
  private readonly ready = signal(false);

  protected readonly filter = computed<LogFilter>(() => (this.ready() ? this.list.filter() : { ...NO_FILTER, view: 'list' }));
  protected readonly rows = computed(() =>
    (this.ready() ? this.list.items() : []).map((row) => ({
      ...row,
      date: movementDate(row.movement),
      location: this.warehouses.locationLabel(row.movement.warehouseId, row.movement.shelfId),
    })),
  );
  protected readonly groupRows = computed(() =>
    (this.ready() ? this.groups.items() : []).map((group) => ({
      ...group,
      key: `${group.materialId ?? ''}|${group.date ?? ''}|${group.type ?? ''}`,
      label:
        this.filter().view === 'item'
          ? `${group.materialCode ?? ''} — ${group.materialName ?? '—'}`
          : this.filter().view === 'day'
            ? (group.date ?? '')
            : group.type
              ? MOVEMENT_LABELS[group.type]
              : '—',
    })),
  );
  protected readonly hasFilters = computed(() => {
    const f = this.filter();
    return f.direction !== 'all' || !!f.type || !!f.from || !!f.to || !!f.q;
  });

  constructor() {
    let first = true;
    // Movements posted here or by someone else: read the shown page again, at most once a second.
    effect((onCleanup) => {
      this.inventory.revision();
      this.warehouseId();
      if (!this.ready()) return;
      const timer = setTimeout(() => untracked(() => void this.current().reload()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => {
      this.list?.destroy();
      this.groups?.destroy();
    });
  }

  ngOnInit(): void {
    const initial: LogFilter = { ...NO_FILTER, view: 'list' };
    this.list = new PagedQuery<LogFilter, MovementRow>(initial, this.limit(), (f, page, size) => this.inventory.movementPage(this.toServer(f), page, size));
    this.groups = new PagedQuery<LogFilter, MovementGroup>(initial, 25, (f, page, size) =>
      this.inventory.movementGroups(this.toServer(f), f.view === 'list' ? 'item' : f.view, page, size),
    );
    this.ready.set(true);
  }

  protected set(change: Partial<LogFilter>, options: { debounce?: boolean } = {}): void {
    const next = { ...this.list.filter(), ...change };
    // Only the shown table asks the server; the other one reads when it is opened.
    if (next.view === 'list') {
      this.groups.patchQuietly(next);
      this.list.patch(next, options);
    } else {
      this.list.patchQuietly(next);
      this.groups.patch(next, options);
    }
  }

  protected reset(): void {
    this.set(NO_FILTER);
  }

  /** Exports every movement matching the filter, not only the shown page. */
  protected async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const filter = this.toServer(this.list.filter());
      const rows = await readAllPages((page) => this.inventory.movementPage(filter, page, 200), this.toast, 'حركة');
      if (!rows) return;
      downloadCsv(
        'stock-movements',
        ['التاريخ', 'الرمز', 'العنصر', 'نوع الحركة', 'الكمية', 'الموقع', 'سعر الوحدة', 'المرجع'],
        rows.map(({ movement: m, materialCode, materialName }) => [
          movementDate(m),
          materialCode,
          materialName,
          MOVEMENT_LABELS[m.type],
          m.quantity,
          this.warehouses.locationLabel(m.warehouseId, m.shelfId),
          m.unitCost ?? '',
          m.documentNo || m.reference,
        ]),
      );
    } finally {
      this.exporting.set(false);
    }
  }

  private current(): PagedQuery<LogFilter, unknown> {
    return this.list.filter().view === 'list' ? this.list : this.groups;
  }

  private toServer(f: LogFilter): MovementFilter {
    // «مناقلة» is a type of its own; choosing it with a different type filter shows the transfers.
    return {
      warehouseId: this.warehouseId() ?? '',
      type: f.direction === 'transfer' ? 'transfer' : f.type,
      direction: f.direction === 'in' || f.direction === 'out' ? f.direction : '',
      from: f.from,
      to: f.to,
      q: f.q,
    };
  }
}
