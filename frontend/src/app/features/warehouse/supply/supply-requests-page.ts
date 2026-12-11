import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CardLedgers } from '@application/state/card-ledgers';
import { InventoryReportsStore } from '@application/state/inventory-reports.store';
import { InventoryStore } from '@application/state/inventory.store';
import { PagedQuery } from '@application/state/paged-query';
import { PurchaseStore } from '@application/state/purchase.store';
import { WarehouseStore } from '@application/state/warehouse.store';
import { CanDirective } from '@core/auth/can.directive';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, PRIORITY_LABELS, PurchasePriority, UNIT_LABELS } from '@domain/models';
import { SupplySuggestion } from '@domain/ports/inventory-reports.gateway';
import { SupplyRequestCounts, SupplyRequestFilter, SupplyRequestRow, SupplySegment, SupplySort } from '@domain/ports/supply-requests';
import { createPurchaseStages, currentStageIndex, purchaseProgress, purchaseStatusLabel, stockLevel, suggestedSupply, todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ProgressBar } from '@shared/ui/progress/progress';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { StageDots } from '@features/procurement/shared/stage-dots';
import { ItemPicker } from '../shared/item-picker';

const ROWS_PER_PAGE = 25;
const SUGGESTIONS_PER_PAGE = 12;

/** Wait after a change on the server before the tables are read again. */
const REFRESH_DELAY_MS = 500;

/** Screen 3 — warehouse supply requests, their stage and tracking. Every list, count and total comes from the server. */
@Component({
  selector: 'app-supply-requests-page',
  imports: [ArCountPipe, RouterLink, CanDirective, PageHeader, StatCard, Icon, Modal, EmptyState, ProgressBar, StageDots, ItemPicker, Pager, MoneyPipe, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supply-requests-page.html',
  styleUrls: ['../shared/warehouse-common.scss', './supply-requests-page.scss'],
})
export class SupplyRequestsPage implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly purchases = inject(PurchaseStore);
  private readonly reports = inject(InventoryReportsStore);
  private readonly ledgers = inject(CardLedgers);
  protected readonly inventory = inject(InventoryStore);
  protected readonly warehouses = inject(WarehouseStore);

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly priorityLabels = PRIORITY_LABELS;
  protected readonly priorities = Object.keys(PRIORITY_LABELS) as PurchasePriority[];
  protected readonly today = todayIso();

  protected readonly creating = signal(false);
  protected readonly itemId = signal<EntityId | null>(null);
  protected readonly quantity = signal(0);
  protected readonly priority = signal<PurchasePriority>('normal');
  protected readonly destination = signal<EntityId | null>(null);

  protected readonly segments: { key: SupplySegment & keyof SupplyRequestCounts; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'open', label: 'قيد الشراء' },
    { key: 'awaiting', label: 'اجتازت الجودة — بانتظار الاستلام' },
    { key: 'late', label: 'متأخرة' },
    { key: 'rejected', label: 'مرفوضة بالجودة' },
    { key: 'received', label: 'مستلمة' },
  ];

  /** Over every supply request; undefined until the server has answered. */
  protected readonly counts = signal<SupplyRequestCounts | undefined>(undefined);

  protected readonly requests = new PagedQuery<Required<Omit<SupplyRequestFilter, 'materialId'>>, SupplyRequestRow>(
    { segment: 'all', q: '', warehouseId: '', sort: 'number' },
    ROWS_PER_PAGE,
    async (filter, page, size) => {
      const result = await this.reports.supplyRequests(filter, page, size);
      this.counts.set(result.counts);
      return result;
    },
  );

  /** Items under their minimum that have no open supply request yet. */
  protected readonly suggestions = new PagedQuery<{ q: string }, SupplySuggestion>({ q: '' }, SUGGESTIONS_PER_PAGE, ({ q }, page, size) =>
    this.reports.supplySuggestions({ q, hasOpenRequest: false }, page, size),
  );

  protected readonly rows = computed(() =>
    this.requests.items().map((request) => {
      const flow = {
        stages: createPurchaseStages().map((stage, i) => ({ ...stage, done: request.stagesDone[i] ?? false })),
        qualityResult: request.qualityResult,
      };
      const stage = currentStageIndex(flow);
      const received = request.stagesDone[request.stagesDone.length - 1] ?? false;
      return {
        request,
        flow,
        stage,
        received,
        status: purchaseStatusLabel(flow),
        progress: purchaseProgress(flow),
        createdOn: request.createdAt.slice(0, 10),
        // Passed quality control (the ninth stage) and not yet in the warehouse.
        awaiting: !received && request.qualityResult === 'passed' && (request.stagesDone[request.stagesDone.length - 2] ?? false),
      };
    }),
  );

  protected readonly selected = computed(() => this.inventory.find(this.itemId()));
  /** The chosen card's supply requests that are not received yet. */
  private readonly openForItem = signal<readonly SupplyRequestRow[]>([]);

  protected readonly selectedInfo = computed(() => {
    const m = this.selected();
    if (!m) return null;
    const ledger = this.ledgers.get(m.id);
    const lastPurchase = [...(ledger?.rows ?? [])].reverse().find((r) => r.quantity > 0 && r.type === 'receipt');
    return {
      material: m,
      level: stockLevel(m.stock, m.minStock, m.maxStock),
      suggested: suggestedSupply(m),
      lastPrice: lastPurchase?.unitPrice ?? null,
      lastDate: lastPurchase?.date ?? null,
      places: m.locations.filter((l) => l.quantity > 0).map((l) => `${this.warehouses.locationLabel(l.warehouseId, l.shelfId)}: ${l.quantity}`),
      open: this.openForItem().filter((r) => r.materialId === m.id),
    };
  });

  constructor() {
    // Reads the chosen card's ledger (last purchase price) and its open requests, for the form.
    let asked = 0;
    effect(() => {
      const id = this.itemId();
      this.inventory.revision();
      const ticket = ++asked;
      untracked(() => {
        this.ledgers.need(id);
        this.openForItem.set([]);
        if (!id) return;
        void this.reports.supplyRequests({ segment: 'pending', materialId: id }, 1, 20).then(
          (page) => ticket === asked && this.openForItem.set(page.items),
          () => undefined,
        );
      });
    });

    let first = true;
    effect((onCleanup) => {
      this.inventory.revision();
      const timer = setTimeout(
        () => untracked(() => void Promise.all([this.requests.reload(), this.suggestions.reload()])),
        first ? 0 : REFRESH_DELAY_MS,
      );
      first = false;
      onCleanup(() => clearTimeout(timer));
    });

    inject(DestroyRef).onDestroy(() => {
      this.requests.destroy();
      this.suggestions.destroy();
    });
  }

  protected setSegment(segment: SupplySegment): void {
    this.requests.patch({ segment });
  }

  protected setSort(sort: SupplySort): void {
    this.requests.patch({ sort });
  }

  ngOnInit(): void {
    const item = this.route.snapshot.queryParamMap.get('item');
    if (item) void this.openCreate(item);
  }

  protected async openCreate(materialId: EntityId | null = null, quantity?: number): Promise<void> {
    if (materialId && !(await this.inventory.ensure(materialId))) {
      this.toast.error('تعذّر فتح بطاقة العنصر', 'حاول مرة أخرى.');
      return;
    }
    this.itemId.set(materialId);
    this.priority.set('normal');
    this.applyItemDefaults(quantity);
    this.creating.set(true);
  }

  protected selectItem(id: EntityId | null): void {
    this.itemId.set(id);
    this.applyItemDefaults();
  }

  private applyItemDefaults(quantity?: number): void {
    const m = this.selected();
    this.quantity.set(quantity ?? (m ? suggestedSupply(m) : 0));
    this.destination.set(m?.locations[0]?.warehouseId ?? null);
  }

  protected async create(): Promise<void> {
    const m = this.selected();
    if (!m || this.quantity() <= 0) return;
    const request = await this.purchases.create({
      title: m.name,
      materialId: m.id,
      warehouseId: this.destination(),
      quantity: this.quantity(),
      unit: m.unit,
      priority: this.priority(),
    }).catch((error: Error) => {
      this.toast.error('تعذّر إنشاء طلب التوريد', error.message);
      return null;
    });
    if (!request) return;
    this.creating.set(false);
    this.toast.success('تم إنشاء طلب التوريد', `${request.number} — أكمل طلب العروض والشراء حتى فحص الجودة`);
    void this.router.navigate(['/procurement/requests', request.id]);
  }

  protected open(id: EntityId): void {
    void this.router.navigate(['/procurement/requests', id]);
  }

  protected receive(id: EntityId, event: Event): void {
    event.stopPropagation();
    void this.router.navigate(['/warehouse/movements'], { queryParams: { tab: 'in', supply: id } });
  }
}
