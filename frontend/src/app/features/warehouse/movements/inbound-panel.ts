import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { AuthorizationService } from '@application/auth/authorization.service';
import { CardLedgers } from '@application/state/card-ledgers';
import { InventoryReportsStore } from '@application/state/inventory-reports.store';
import { PagedQuery } from '@application/state/paged-query';
import { SupplyRequestRow } from '@domain/ports/supply-requests';
import { MovementFilter, MovementGroup, MovementRow } from '@domain/ports/stock-movements';
import { Pager } from '../../../shared/ui/pager/pager';
import { readAllPages } from '../shared/export-pages';
import { RouterLink } from '@angular/router';
import { InventoryStore } from '@application/state/inventory.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { SupplierStore } from '@application/state/supplier.store';
import { WarehouseStore } from '@application/state/warehouse.store';
import { WarehouseUseCase } from '@application/use-cases/warehouse.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment, EntityId, IsoDate, RECEIPT_SOURCE_LABELS, ReceiptSource, Unit, UNIT_LABELS } from '@domain/models';
import { movementDate, todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { AttachmentList } from '@shared/ui/file-drop/attachment-list';
import { FileDrop } from '@shared/ui/file-drop/file-drop';
import { Icon } from '@shared/ui/icon/icon';
import { SupplierPicker } from '../../procurement/shared/supplier-picker';
import { Modal } from '@shared/ui/modal/modal';
import { downloadCsv } from '../shared/csv';
import { ItemPicker } from '../shared/item-picker';
import { LocationPicker } from '../shared/location-picker';

interface ReceiptFilter {
  readonly source: ReceiptSource | '';
  readonly supplierId: string;
  readonly from: string;
  readonly to: string;
  readonly q: string;
}

/** A receipt document as the server added it up, with its lines once they are read. */
interface OpenInvoice {
  readonly group: MovementGroup;
  readonly lines: readonly MovementRow[] | undefined;
}

/** Section 1 of screen 4 — recording incoming material (تسجيل الوارد) and browsing invoices. */
@Component({
  selector: 'app-inbound-panel',
  imports: [RouterLink, CanDirective, Icon, Modal, EmptyState, FileDrop, AttachmentList, ItemPicker, LocationPicker, MoneyPipe, NumPipe, ArDatePipe, Pager, SupplierPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inbound-panel.html',
  styleUrls: ['../shared/warehouse-common.scss', './movements.scss'],
})
export class InboundPanel {
  private readonly toast = inject(ToastService);
  private readonly flows = inject(WarehouseUseCase);
  private readonly purchases = inject(PurchaseStore);
  private readonly auth = inject(AuthorizationService);
  protected readonly inventory = inject(InventoryStore);
  protected readonly warehouses = inject(WarehouseStore);
  protected readonly suppliers = inject(SupplierStore);

  /** Pre-selections coming from the URL. */
  readonly presetItem = input<EntityId | null>(null);
  readonly presetSupply = input<EntityId | null>(null);

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly sourceLabels = RECEIPT_SOURCE_LABELS;
  protected readonly sources: ReceiptSource[] = ['supply', 'invoice', 'return', 'other'];
  protected readonly allSources = Object.keys(RECEIPT_SOURCE_LABELS) as ReceiptSource[];

  // Form
  protected readonly itemId = signal<EntityId | null>(null);
  protected readonly quantity = signal(0);
  protected readonly date = signal<IsoDate>(todayIso());
  protected readonly source = signal<ReceiptSource>('invoice');
  protected readonly purchaseId = signal<EntityId | null>(null);
  protected readonly documentNo = signal('');
  protected readonly supplierId = signal<EntityId | null>(null);
  protected readonly unitCost = signal(0);
  protected readonly warehouseId = signal<EntityId | null>(null);
  protected readonly shelfId = signal<EntityId | null>(null);
  protected readonly expiryDate = signal<IsoDate | ''>('');
  protected readonly attachments = signal<readonly Attachment[]>([]);
  protected readonly note = signal('');

  // Browser: every receipt is searched and filtered by the server; the tables show one page of lines or of documents.
  protected readonly view = signal<'invoices' | 'lines'>('invoices');
  protected readonly invoicePages = new PagedQuery<ReceiptFilter, MovementGroup>(
    { source: '', supplierId: '', from: '', to: '', q: '' },
    25,
    (filter, page, size) => this.inventory.movementGroups(this.receiptFilter(filter), 'document', page, size),
  );
  protected readonly linePages = new PagedQuery<ReceiptFilter, MovementRow>(
    { source: '', supplierId: '', from: '', to: '', q: '' },
    50,
    (filter, page, size) => this.inventory.movementPage(this.receiptFilter(filter), page, size),
  );
  protected readonly openInvoice = signal<OpenInvoice | null>(null);
  protected readonly invoiceOpen = signal(false);
  protected readonly exporting = signal(false);
  private readonly ledgers = inject(CardLedgers);

  protected readonly material = computed(() => this.inventory.find(this.itemId()));

  /**
   * A receipt against a supply request closes the request's last stage on the server, which posts the request's own quantity,
   * price and warehouse: those fields show what the request holds and cannot be changed here.
   */
  protected readonly request = computed(() => (this.source() === 'supply' ? this.purchases.find(this.purchaseId()) : undefined));
  protected readonly fromRequest = computed(() => !!this.request());
  protected readonly warehouseFromRequest = computed(() => !!this.request()?.warehouseId);

  private readonly reportsStore = inject(InventoryReportsStore);
  private readonly awaitingSupply = signal<readonly SupplyRequestRow[]>([]);

  /**
   * Requests that passed QC and wait to be received (optionally for the chosen item): the supply requests as the server
   * lists them, then the loaded requests without a card, and the chosen one if it is in neither.
   */
  protected readonly awaiting = computed<readonly { id: EntityId; number: string; title: string; quantity: number; unit: Unit }[]>(() => {
    const options = [...this.awaitingSupply(), ...this.flows.awaitingReceipt().filter((r) => !r.materialId)];
    const chosen = this.request();
    return chosen && !options.some((o) => o.id === chosen.id) ? [chosen, ...options] : options;
  });

  protected readonly costPreview = computed(() => {
    const m = this.material();
    const ledger = this.ledgers.get(this.itemId());
    const qty = this.quantity();
    if (!m || !ledger || qty <= 0) return null;
    const newQty = ledger.quantity + qty;
    const newValue = ledger.value + qty * this.unitCost();
    return {
      average: newQty ? newValue / newQty : this.unitCost(),
      fifo: ledger.lots.length ? ledger.lots[0].unitCost : this.unitCost(),
    };
  });

  protected readonly error = computed<string | null>(() => {
    if (!this.itemId()) return 'اختر رمز بطاقة العنصر';
    if (this.quantity() <= 0) return 'أدخل الكمية';
    if (!this.date()) return 'أدخل التاريخ';
    if (this.source() === 'supply' && !this.purchaseId()) return 'اختر رقم طلب التوريد';
    if (this.source() === 'invoice' && !this.documentNo().trim()) return 'أدخل رقم فاتورة الشراء';
    if (this.unitCost() < 0) return 'سعر الشراء غير صالح';
    if (!this.warehouseId()) return 'حدد المستودع';
    return null;
  });

  protected readonly lines = computed(() =>
    this.linePages.items().map((row) => ({ ...row, place: this.warehouses.locationLabel(row.movement.warehouseId, row.movement.shelfId) })),
  );

  private receiptFilter(filter: ReceiptFilter): MovementFilter {
    return { type: 'receipt', ...filter };
  }

  protected setView(view: 'invoices' | 'lines'): void {
    if (view === this.view()) return;
    this.view.set(view);
    void this.shown().reload();
  }

  protected filterReceipts(change: Partial<ReceiptFilter>, options: { debounce?: boolean } = {}): void {
    const [shown, hidden] = this.view() === 'invoices' ? [this.invoicePages, this.linePages] : [this.linePages, this.invoicePages];
    hidden.patchQuietly(change);
    shown.patch(change, options);
  }

  protected receipts(): PagedQuery<ReceiptFilter, unknown> {
    return this.shown();
  }

  private shown(): PagedQuery<ReceiptFilter, unknown> {
    return this.view() === 'invoices' ? this.invoicePages : this.linePages;
  }

  constructor() {
    // The documents name their supplier by id: read the ones on screen.
    effect(() => {
      const ids = [...this.invoicePages.items().map((g) => g.supplierId), this.openInvoice()?.group.supplierId];
      untracked(() => void this.suppliers.ensureMany(ids));
    });
    effect(() => {
      const item = this.itemId();
      untracked(() => this.ledgers.need(item));
    });
    effect(() => {
      this.inventory.revision();
      untracked(() => {
        if (this.auth.can('procurement.view')) void this.purchases.loadAwaitingReceipt().catch(() => undefined);
      });
    });
    let asked = 0;
    effect(() => {
      const materialId = this.itemId() ?? '';
      this.inventory.revision();
      const ticket = ++asked;
      untracked(
        () =>
          void this.reportsStore.supplyRequests({ segment: 'awaiting', materialId }, 1, 200).then(
            (page) => ticket === asked && this.awaitingSupply.set(page.items),
            () => undefined,
          ),
      );
    });
    let first = true;
    effect((onCleanup) => {
      this.inventory.revision();
      const timer = setTimeout(() => untracked(() => void this.shown().reload()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => {
      this.invoicePages.destroy();
      this.linePages.destroy();
    });
    effect(() => {
      const item = this.presetItem();
      if (item) untracked(() => this.selectItem(item));
    });
    effect(() => {
      const supply = this.presetSupply();
      if (supply) untracked(() => {
        this.source.set('supply');
        this.selectSupply(supply);
      });
    });
  }

  protected selectItem(id: EntityId | null): void {
    this.itemId.set(id);
    const m = this.material();
    if (!m) return;
    if (this.purchaseId() && this.purchases.find(this.purchaseId())?.materialId !== id) this.purchaseId.set(null);
    this.unitCost.set(Math.round(m.unitCost * 1000) / 1000);
    const place = m.locations.find((l) => l.quantity > 0) ?? m.locations[0];
    this.warehouseId.set(place?.warehouseId ?? null);
    this.shelfId.set(place?.shelfId ?? null);
  }

  protected setSource(source: ReceiptSource): void {
    this.source.set(source);
    if (source !== 'supply') this.purchaseId.set(null);
  }

  /** Choosing the supply-request number fills item, quantity, price and destination. */
  protected async selectSupply(id: string): Promise<void> {
    const request = await this.purchases.ensure(id || null);
    this.purchaseId.set(request?.id ?? null);
    if (!request) return;
    if (request.materialId) {
      await this.inventory.ensure(request.materialId);
      this.selectItem(request.materialId);
    }
    const award = this.flows.receivableAward(request);
    this.quantity.set(award?.quantity ?? request.quantity);
    this.documentNo.set(request.number);
    this.supplierId.set(award?.supplierId ?? request.supplierId);
    const price = award?.unitPrice ?? request.unitPrice;
    if (price !== null && price !== undefined) this.unitCost.set(price);
    if (request.warehouseId) {
      this.warehouseId.set(request.warehouseId);
      this.shelfId.set(this.material()?.locations.find((l) => l.warehouseId === request.warehouseId)?.shelfId ?? null);
    }
  }

  protected async save(): Promise<void> {
    if (this.error()) return;
    const m = this.material()!;
    const request = this.purchases.find(this.purchaseId());
    const done = await this.flows.receive({
      materialId: m.id,
      warehouseId: this.warehouseId()!,
      shelfId: this.shelfId(),
      quantity: this.quantity(),
      unitCost: this.unitCost(),
      date: this.date(),
      source: this.source(),
      documentNo: this.documentNo().trim(),
      reference: this.note().trim() || `${RECEIPT_SOURCE_LABELS[this.source()]} ${this.documentNo().trim()}`.trim(),
      supplierId: this.supplierId(),
      purchaseId: this.purchaseId(),
      expiryDate: this.expiryDate() || null,
      attachments: this.attachments(),
    });
    if (!done) return;
    this.toast.success('تم تسجيل الوارد وتحديث السعر', `${this.quantity()} ${UNIT_LABELS[m.unit]} — ${m.name}`);
    this.resetForm();
  }

  protected resetForm(): void {
    this.itemId.set(null);
    this.quantity.set(0);
    this.date.set(todayIso());
    this.purchaseId.set(null);
    this.documentNo.set('');
    this.unitCost.set(0);
    this.warehouseId.set(null);
    this.shelfId.set(null);
    this.expiryDate.set('');
    this.attachments.set([]);
    this.note.set('');
  }

  protected addFiles(files: readonly Attachment[]): void {
    this.attachments.update((list) => [...list, ...files]);
  }

  protected removeFile(id: EntityId): void {
    this.attachments.update((list) => list.filter((f) => f.id !== id));
  }

  /** Opens a document and reads its lines. */
  protected async showInvoice(group: MovementGroup): Promise<void> {
    this.openInvoice.set({ group, lines: undefined });
    this.invoiceOpen.set(true);
    const filter: MovementFilter = group.movementId
      ? { movementId: group.movementId }
      : { type: 'receipt', documentNo: group.documentNo ?? '', source: group.source ?? '', supplierId: group.supplierId ?? '' };
    try {
      const result = await this.inventory.movementPage(filter, 1, 200);
      if (this.openInvoice()?.group === group) this.openInvoice.set({ group, lines: result.items });
    } catch {
      this.toast.error('تعذّر تحميل أسطر المستند', 'أغلق النافذة وحاول مرة أخرى.');
    }
  }

  /** Exports every receipt line matching the filters, not only the shown page. */
  protected async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const filter = this.receiptFilter(this.shown().filter());
      const rows = await readAllPages((page) => this.inventory.movementPage(filter, page, 200), this.toast, 'سطر');
      if (!rows) return;
      await this.suppliers.ensureMany(rows.map((row) => row.movement.supplierId));
      downloadCsv(
        'receipts',
        ['التاريخ', 'المصدر', 'رقم المستند', 'المورد', 'الرمز', 'العنصر', 'الكمية', 'سعر الوحدة', 'المبلغ', 'الموقع'],
        rows.map(({ movement: m, materialCode, materialName }) => [
          movementDate(m),
          m.source ? RECEIPT_SOURCE_LABELS[m.source] : '',
          m.documentNo,
          this.suppliers.find(m.supplierId)?.name ?? '',
          materialCode,
          materialName,
          m.quantity,
          m.unitCost ?? '',
          (m.quantity * (m.unitCost ?? 0)).toFixed(2),
          this.warehouses.locationLabel(m.warehouseId, m.shelfId),
        ]),
      );
    } finally {
      this.exporting.set(false);
    }
  }
}
