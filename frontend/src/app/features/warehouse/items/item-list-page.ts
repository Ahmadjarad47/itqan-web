import { ChangeDetectionStrategy, Component, computed, inject, signal, DestroyRef, effect, untracked } from '@angular/core';
import { PagedQuery } from '@application/state/paged-query';
import { MaterialFilter, MaterialSummary } from '@domain/ports/repositories';
import { Pager } from '../../../shared/ui/pager/pager';
import { Router } from '@angular/router';
import { CustomFieldStore } from '@application/state/custom-field.store';
import { InventoryStore } from '@application/state/inventory.store';
import { CatalogOptionStore, WarehouseStore } from '@application/state/warehouse.store';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import {
  CATALOG_LIST_LABELS,
  CatalogList,
  CatalogOption,
  COST_METHOD_LABELS,
  CustomFieldDefinition,
  CustomFieldValue,
  formatCustomValue,
  Material,
  UNIT_LABELS,
} from '@domain/models';
import { sellingPrice, stockLevel, StockLevel } from '@domain/rules';
import { MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { downloadCsv } from '../shared/csv';
import { ItemWizard } from './item-wizard';

/** Screen 2 — product cards (بطاقات المنتجات). */
@Component({
  selector: 'app-item-list-page',
  imports: [ArCountPipe, CanDirective, PageHeader, StatCard, Icon, Modal, EmptyState, MoneyPipe, NumPipe, ItemWizard, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './item-list-page.html',
  styleUrls: ['../shared/warehouse-common.scss', './item-list-page.scss'],
})
export class ItemListPage {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fieldDefinitions = inject(CustomFieldStore);
  protected readonly inventory = inject(InventoryStore);
  protected readonly options = inject(CatalogOptionStore);
  protected readonly warehouses = inject(WarehouseStore);

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly methodLabels = COST_METHOD_LABELS;
  protected readonly listLabels = CATALOG_LIST_LABELS;
  protected readonly columns = computed(() => this.fieldDefinitions.listColumns('material'));

  /** One page of cards as the server filters and sorts them: every card is searched, not only the shown ones. */
  protected readonly list = new PagedQuery<MaterialFilter, Material>(
    { q: '', categoryId: '', natureId: '', warehouseId: '', level: '', sort: 'code' },
    50,
    (filter, page, size) => this.inventory.page(filter, page, size),
  );
  /** Figures over every card, from the server. */
  protected readonly summary = signal<MaterialSummary | undefined>(undefined);
  protected readonly exporting = signal(false);
  protected readonly creating = signal(false);
  protected readonly listsOpen = signal(false);
  protected readonly listTab = signal<CatalogList>('category');
  protected readonly optionName = signal('');
  protected readonly optionCode = signal('');

  protected readonly rows = computed(() => this.list.items().map((card) => this.row(this.inventory.find(card.id) ?? card)));

  private row(material: Material) {
    return {
      material,
      level: stockLevel(material.stock, material.minStock, material.maxStock),
      value: material.stock * material.unitCost,
      sell: sellingPrice(material.unitCost, material.margin),
      places: material.locations.filter((l) => l.quantity > 0).length,
      ratio: material.maxStock ? Math.min(1, material.stock / material.maxStock) : material.minStock ? Math.min(1, material.stock / (material.minStock * 2)) : 1,
    };
  }

  constructor() {
    let first = true;
    // Whenever the inventory changes (here or by someone else) the shown page and the figures are read again, at most once a second.
    effect((onCleanup) => {
      this.inventory.revision();
      const timer = setTimeout(() => untracked(() => this.refresh()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  private refresh(): void {
    void this.list.reload();
    this.inventory
      .cardSummary()
      .then((summary) => this.summary.set(summary))
      .catch(() => this.summary.set(undefined));
  }

  protected readonly listOptions = computed(() => (this.listTab() === 'category' ? this.options.categories() : this.options.natures()));
  protected readonly usage = computed<ReadonlyMap<string, number>>(() => this.summary()?.optionUsage ?? new Map());

  protected format(field: CustomFieldDefinition, value: CustomFieldValue | undefined): string {
    return formatCustomValue(field, value);
  }

  protected open(material: Material): void {
    void this.router.navigate(['/warehouse/items', material.id]);
  }

  protected addOption(): void {
    const name = this.optionName().trim();
    if (!name) return;
    this.options.create(this.listTab(), name, this.optionCode().trim() || name.slice(0, 3));
    this.optionName.set('');
    this.optionCode.set('');
  }

  protected renameOption(option: CatalogOption, name: string): void {
    if (name.trim() && name.trim() !== option.name) this.options.update(option.id, { name: name.trim() });
  }

  protected recodeOption(option: CatalogOption, code: string): void {
    if (code.trim() && code.trim().toUpperCase() !== option.code) this.options.update(option.id, { code: code.trim() });
  }

  protected async removeOption(option: CatalogOption): Promise<void> {
    if (this.usage().get(option.id)) {
      this.toast.warning('لا يمكن الحذف', 'هذا الخيار مستخدم في بطاقات منتجات');
      return;
    }
    if (await this.confirm.ask({ title: 'حذف الخيار', message: `حذف «${option.name}» من القائمة؟`, confirmLabel: 'حذف', danger: true })) {
      this.options.remove(option.id);
    }
  }

  /** Exports every card matching the filter, not only the shown page. */
  protected async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const filter = this.list.filter();
      const cards: Material[] = [];
      for (let number = 1; ; number++) {
        const result = await this.inventory.page(filter, number, 200);
        cards.push(...result.items);
        if (number * 200 >= result.total) break;
        if (number % 25 === 1) this.toast.warning('جارٍ التصدير', `${cards.length.toLocaleString('en')} من ${result.total.toLocaleString('en')} بطاقة`);
      }
      downloadCsv(
        'product-cards',
        ['الرمز', 'الاسم', 'الفئة', 'التصنيف', 'الوحدة', 'الرصيد', 'الحد الأدنى', 'الحد الأقصى', 'تكلفة الوحدة', 'سعر البيع', 'طريقة التكلفة', 'القيمة'],
        cards.map((card) => this.row(card)).map((r) => [
          r.material.code,
          r.material.name,
          this.options.name(r.material.categoryId),
          this.options.name(r.material.natureId),
          UNIT_LABELS[r.material.unit],
          r.material.stock,
          r.material.minStock,
          r.material.maxStock,
          r.material.unitCost.toFixed(4),
          r.sell.toFixed(2),
          COST_METHOD_LABELS[r.material.costMethod],
          r.value.toFixed(2),
        ]),
      );
    } catch {
      this.toast.error('تعذّر التصدير', 'حاول مرة أخرى.');
    } finally {
      this.exporting.set(false);
    }
  }
}
