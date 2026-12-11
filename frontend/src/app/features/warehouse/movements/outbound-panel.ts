import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { CardLedgers } from '@application/state/card-ledgers';
import { InventoryStore } from '@application/state/inventory.store';
import { PagedQuery } from '@application/state/paged-query';
import { DepartmentStore } from '@application/state/organization.store';
import { ProjectStore } from '@application/state/project.store';
import { RequisitionStore, WarehouseStore } from '@application/state/warehouse.store';
import { WarehouseUseCase } from '@application/use-cases/warehouse.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { RequisitionCounts } from '@domain/ports/repositories';
import { RequisitionFilter, RequisitionRow } from '@domain/ports/requisition-board';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, IsoDate, Requisition, REQUISITION_STATUS_LABELS, RequisitionStatus, UNIT_LABELS } from '@domain/models';
import { countDifference, diffDays, previewIssueCost, sellingPrice, todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { Pager } from '@shared/ui/pager/pager';
import { ItemPicker } from '../shared/item-picker';
import { LocationPicker } from '../shared/location-picker';
import { MovementLog } from '../shared/movement-log';
import { RequisitionFormDialog } from './requisition-form-dialog';

export type OutboundReason = 'requisition' | 'transfer' | 'writeoff' | 'count';

const REASONS: { key: OutboundReason; label: string }[] = [
  { key: 'requisition', label: 'طلب احتياج لأحد المشاريع / الأقسام' },
  { key: 'transfer', label: 'مناقلة بين المستودعات' },
  { key: 'writeoff', label: 'شطب من المخزون (إتلاف)' },
  { key: 'count', label: 'تسوية جرد' },
];

const ROWS_PER_PAGE = 25;

/** Wait after a change on the server before the board is read again. */
const REFRESH_DELAY_MS = 500;

interface IssueLine {
  lineId: EntityId;
  materialId: EntityId;
  requested: number;
  note: string;
  warehouseId: EntityId | null;
  shelfId: EntityId | null;
  quantity: number;
  sellPrice: number | null;
}

/** Section 2 of screen 4 — outgoing material (تسجيل الصادر). */
@Component({
  selector: 'app-outbound-panel',
  imports: [ArCountPipe, CanDirective, Icon, Modal, EmptyState, ItemPicker, LocationPicker, MovementLog, RequisitionFormDialog, Pager, MoneyPipe, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './outbound-panel.html',
  styleUrls: ['../shared/warehouse-common.scss', './movements.scss'],
})
export class OutboundPanel {
  private readonly ledgers = inject(CardLedgers);
  private readonly toast = inject(ToastService);
  private readonly flows = inject(WarehouseUseCase);
  protected readonly inventory = inject(InventoryStore);
  protected readonly requisitions = inject(RequisitionStore);
  protected readonly warehouses = inject(WarehouseStore);
  protected readonly departments = inject(DepartmentStore);
  protected readonly projects = inject(ProjectStore);

  readonly presetItem = input<EntityId | null>(null);

  protected readonly reasons = REASONS;
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly statusLabels = REQUISITION_STATUS_LABELS;
  protected readonly statuses = Object.keys(REQUISITION_STATUS_LABELS) as RequisitionStatus[];
  protected readonly today = todayIso();

  protected readonly reason = signal<OutboundReason>('requisition');

  // Requisition board
  protected readonly formOpen = signal(false);
  protected readonly formOrigin = signal<'system' | 'paper'>('system');

  /** Counted by the server over every requisition; undefined until it has answered. */
  protected readonly counts = signal<RequisitionCounts | undefined>(undefined);

  /** The board is searched, filtered, ordered and paged by the server. */
  protected readonly board = new PagedQuery<Required<RequisitionFilter>, RequisitionRow>(
    { status: 'open', q: '', sort: 'due' },
    ROWS_PER_PAGE,
    async (filter, page, size) => {
      const result = await this.requisitions.search(filter, page, size);
      this.counts.set(result.counts);
      return result;
    },
  );

  // Issue dialog
  protected readonly issueOpen = signal(false);
  protected readonly issuing = signal<Requisition | null>(null);
  protected readonly issueLines = signal<IssueLine[]>([]);
  protected readonly issueDate = signal<IsoDate>(todayIso());

  // Transfer / write-off form
  protected readonly itemId = signal<EntityId | null>(null);
  protected readonly fromWarehouse = signal<EntityId | null>(null);
  protected readonly fromShelf = signal<EntityId | null>(null);
  protected readonly toWarehouse = signal<EntityId | null>(null);
  protected readonly toShelf = signal<EntityId | null>(null);
  protected readonly quantity = signal(0);
  protected readonly date = signal<IsoDate>(todayIso());
  protected readonly reference = signal('');
  /** Stock count: the quantity found at the place (zero is a valid count, so empty is null). */
  protected readonly counted = signal<number | null>(null);

  protected readonly rows = computed(() =>
    this.board.items().map((row) => {
      // The stored copy shows a status change before the server's next page does.
      const requisition = this.requisitions.find(row.requisition.id) ?? row.requisition;
      const open = requisition.status !== 'delivered' && requisition.status !== 'cancelled';
      return {
        requisition,
        lines: row.requisition.lines.map((line, i) => ({ id: line.id, code: row.cards[i]?.code ?? '', quantity: line.quantity })),
        party: this.departments.find(requisition.departmentId)?.name ?? requisition.requester,
        project: this.projects.find(requisition.projectId),
        overdue: open && requisition.dueDate < this.today,
        daysLeft: diffDays(this.today, requisition.dueDate),
        available: row.requisition.lines.every((line, i) => (row.cards[i]?.stock ?? 0) >= line.quantity),
      };
    }),
  );

  protected readonly issueTotals = computed(() => {
    // No total until every card's cost is known: part of it would be a wrong figure.
    let cost: number | null = 0;
    let sale = 0;
    for (const line of this.issueLines()) {
      const m = this.inventory.find(line.materialId);
      const ledger = this.ledgers.get(line.materialId);
      if (!m || line.quantity <= 0) continue;
      cost = cost === null || !ledger ? null : cost + previewIssueCost(ledger, m.costMethod, line.quantity);
      sale += (line.sellPrice ?? 0) * line.quantity;
    }
    return { cost, sale };
  });

  protected readonly issueError = computed<string | null>(() => {
    const lines = this.issueLines();
    if (!this.issueDate()) return 'أدخل تاريخ الصرف';
    if (!lines.some((l) => l.quantity > 0)) return 'أدخل كمية لعنصر واحد على الأقل';
    for (const l of lines) {
      if (l.quantity <= 0) continue;
      if (!l.warehouseId) return 'حدد موقع الصرف لكل عنصر';
      if (l.quantity > this.available(l.materialId, l.warehouseId, l.shelfId)) return 'الكمية أكبر من المتوفر في الموقع المحدد';
    }
    return null;
  });

  protected readonly material = computed(() => this.inventory.find(this.itemId()));
  protected readonly moveCost = computed(() => {
    const m = this.material();
    const ledger = this.ledgers.get(this.itemId());
    return m && ledger && this.quantity() > 0 ? previewIssueCost(ledger, m.costMethod, this.quantity()) : 0;
  });

  /** Stock count: what the system holds at the chosen place and the difference the count would post. */
  protected readonly systemQuantity = computed(() => (this.itemId() ? this.available(this.itemId()!, this.fromWarehouse(), this.fromShelf()) : 0));
  protected readonly countResult = computed(() => (this.counted() === null ? null : countDifference(this.systemQuantity(), this.counted()!)));

  protected readonly moveError = computed<string | null>(() => {
    if (!this.itemId()) return 'اختر رمز بطاقة العنصر';
    // An emptied date field used to reach the server as a bad request with no hint of the field.
    if (!this.date()) return 'أدخل التاريخ';
    if (this.reason() === 'count') {
      if (!this.fromWarehouse()) return 'حدد مكان الجرد';
      if (this.counted() === null || this.counted()! < 0) return 'أدخل الكمية المعدودة';
      if (this.countResult()?.outcome === 'none') return 'الكمية المعدودة تساوي رصيد النظام: لا يوجد فرق';
      return null;
    }
    if (!this.fromWarehouse()) return 'حدد الموقع المصدر';
    if (this.quantity() <= 0) return 'أدخل الكمية';
    if (this.quantity() > this.available(this.itemId()!, this.fromWarehouse()!, this.fromShelf())) return 'الكمية أكبر من المتوفر';
    if (this.reason() === 'transfer') {
      if (!this.toWarehouse()) return 'حدد المستودع المستلم';
      if (this.toWarehouse() === this.fromWarehouse() && this.toShelf() === this.fromShelf()) return 'الموقع المستلم هو نفسه المصدر';
    }
    if (this.reason() === 'writeoff' && !this.reference().trim()) return 'اذكر سبب الشطب';
    return null;
  });

  constructor() {
    let first = true;
    effect((onCleanup) => {
      this.inventory.revision();
      this.requisitions.revision();
      const timer = setTimeout(() => untracked(() => void this.board.reload()), first ? 0 : REFRESH_DELAY_MS);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.board.destroy());

    // The cost of an issue comes from the whole history of each card being issued or moved.
    effect(() => {
      const ids = [this.itemId(), ...this.issueLines().map((line) => line.materialId)];
      untracked(() => this.ledgers.need(...ids));
    });
    effect(() => {
      const item = this.presetItem();
      if (item) untracked(() => this.selectItem(item));
    });
  }

  protected available(materialId: EntityId, warehouseId: EntityId | null, shelfId: EntityId | null): number {
    return this.inventory.find(materialId)?.locations.find((l) => l.warehouseId === warehouseId && l.shelfId === shelfId)?.quantity ?? 0;
  }

  protected setStatus(requisition: Requisition, status: RequisitionStatus): void {
    if (status === 'delivered') {
      void this.openIssue(requisition);
      return;
    }
    this.requisitions.setStatus(requisition.id, status);
    this.toast.info(`${requisition.number}: ${REQUISITION_STATUS_LABELS[status]}`);
  }

  protected newRequisition(origin: 'system' | 'paper'): void {
    this.formOrigin.set(origin);
    this.formOpen.set(true);
  }

  protected async openIssue(requisition: Requisition): Promise<void> {
    // The issue form needs each line's card with its places; they may not have been read yet.
    const cards = await Promise.all(requisition.lines.map((line) => this.inventory.ensure(line.materialId)));
    if (cards.some((card) => !card)) {
      this.toast.error('تعذّر فتح بطاقات عناصر الطلب', 'حاول مرة أخرى.');
      return;
    }
    this.issuing.set(requisition);
    this.issueDate.set(todayIso());
    this.issueLines.set(
      requisition.lines.map((line) => {
        const m = this.inventory.find(line.materialId);
        // Prefer the requested warehouse, then the fullest place.
        const places = (m?.locations ?? []).filter((l) => l.quantity > 0).sort((a, b) => b.quantity - a.quantity);
        const place = places.find((l) => l.warehouseId === requisition.warehouseId && l.quantity >= line.quantity) ?? places.find((l) => l.quantity >= line.quantity) ?? places[0];
        return {
          lineId: line.id,
          materialId: line.materialId,
          requested: line.quantity,
          note: line.note,
          warehouseId: place?.warehouseId ?? null,
          shelfId: place?.shelfId ?? null,
          quantity: Math.min(line.quantity, place?.quantity ?? 0),
          sellPrice: null,
        };
      }),
    );
    this.issueOpen.set(true);
  }

  protected patchLine(lineId: EntityId, changes: Partial<IssueLine>): void {
    this.issueLines.update((lines) => lines.map((l) => (l.lineId === lineId ? { ...l, ...changes } : l)));
  }

  protected suggestSell(line: IssueLine): void {
    const m = this.inventory.find(line.materialId);
    if (m) this.patchLine(line.lineId, { sellPrice: Math.round(sellingPrice(m.unitCost, m.margin) * 100) / 100 });
  }

  /** Null while the card's ledger is being read. */
  protected lineCost(line: IssueLine): number | null {
    const m = this.inventory.find(line.materialId);
    const ledger = this.ledgers.get(line.materialId);
    if (!m || line.quantity <= 0) return m?.unitCost ?? 0;
    return ledger ? previewIssueCost(ledger, m.costMethod, line.quantity) / line.quantity : null;
  }

  protected async confirmIssue(): Promise<void> {
    const requisition = this.issuing();
    if (!requisition || this.issueError()) return;
    if (!(await this.flows.issueRequisition(requisition.id, this.issueLines(), this.issueDate()))) return;
    this.issueOpen.set(false);
    this.toast.success('تم الصرف وتحديث المخزون وسجل العناصر', requisition.number);
  }

  protected setCounted(raw: string): void {
    this.counted.set(raw === '' ? null : Number(raw));
  }

  protected selectItem(id: EntityId | null): void {
    this.itemId.set(id);
    const place = this.material()?.locations.filter((l) => l.quantity > 0).sort((a, b) => b.quantity - a.quantity)[0];
    this.fromWarehouse.set(place?.warehouseId ?? null);
    this.fromShelf.set(place?.shelfId ?? null);
  }

  protected async confirmMove(): Promise<void> {
    if (this.moveError()) return;
    const m = this.material()!;
    if (this.reason() === 'count') {
      const adjusted = await this.inventory.adjust({
        materialId: m.id,
        warehouseId: this.fromWarehouse()!,
        shelfId: this.fromShelf(),
        countedQuantity: this.counted()!,
        date: this.date(),
        reference: this.reference().trim() || 'تسوية جرد',
      });
      if (!adjusted) return;
      this.toast.success('تم تسجيل تسوية الجرد', m.name);
    } else if (this.reason() === 'transfer') {
      const moved = await this.inventory.transfer({
        materialId: m.id,
        from: { warehouseId: this.fromWarehouse()!, shelfId: this.fromShelf() },
        to: { warehouseId: this.toWarehouse()!, shelfId: this.toShelf() },
        quantity: this.quantity(),
        date: this.date(),
        reference: this.reference().trim() || 'مناقلة بين المستودعات',
      });
      if (!moved) return;
      this.toast.success('تمت المناقلة', `${m.name} → ${this.warehouses.locationLabel(this.toWarehouse(), this.toShelf())}`);
    } else {
      const written = await this.inventory.issue({
        materialId: m.id,
        type: 'writeoff',
        warehouseId: this.fromWarehouse(),
        shelfId: this.fromShelf(),
        quantity: this.quantity(),
        date: this.date(),
        reference: `شطب: ${this.reference().trim()}`,
      });
      if (!written) return;
      this.toast.success('تم شطب الكمية من المخزون', m.name);
    }
    this.itemId.set(null);
    this.quantity.set(0);
    this.counted.set(null);
    this.reference.set('');
    this.toWarehouse.set(null);
    this.toShelf.set(null);
  }
}
