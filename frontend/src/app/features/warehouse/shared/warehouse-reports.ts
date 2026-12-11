import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InventoryReportsStore } from '@application/state/inventory-reports.store';
import { WarehouseStore } from '@application/state/warehouse.store';
import { EntityId, UNIT_LABELS } from '@domain/models';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { downloadCsv } from './csv';

type Report = 'stagnant' | 'moving' | 'critical' | 'expiry';

const REPORTS: { key: Report; label: string; icon: string; hint: string }[] = [
  { key: 'stagnant', label: 'العناصر الراكدة', icon: 'archive', hint: 'عناصر لها رصيد ولم تُصرف منذ الفترة المحددة' },
  { key: 'moving', label: 'الأكثر حركة', icon: 'trending', hint: 'أكثر العناصر حركة دخولاً وخروجاً خلال الفترة' },
  { key: 'critical', label: 'الحالات الحرجة (Min/Max)', icon: 'alert', hint: 'عناصر تحت الحد الأدنى أو فوق الحد الأقصى' },
  { key: 'expiry', label: 'اقتراب انتهاء الصلاحية', icon: 'clock', hint: 'دفعات منتهية أو تنتهي صلاحيتها خلال الفترة' },
];

const PERIODS = [7, 30, 60, 90, 180, 365];

/** The four SRS reports, per selected warehouse or across all warehouses. */
@Component({
  selector: 'app-warehouse-reports',
  imports: [ArCountPipe, RouterLink, Icon, EmptyState, NumPipe, MoneyPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './warehouse-reports.html',
  styleUrls: ['./warehouse-common.scss', './warehouse-reports.scss'],
})
export class WarehouseReports {
  private readonly store = inject(InventoryReportsStore);
  protected readonly warehouses = inject(WarehouseStore);

  /** Fixed scope (warehouse page); when null the user can pick the scope. */
  readonly warehouseId = input<EntityId | null>(null);
  readonly lockScope = input(false);

  protected readonly definitions = REPORTS;
  protected readonly periods = PERIODS;
  protected readonly unitLabels = UNIT_LABELS;

  protected readonly report = signal<Report>('stagnant');
  protected readonly scope = linkedSignal(() => this.warehouseId() ?? '');
  protected readonly period = signal(60);

  protected readonly current = computed(() => REPORTS.find((r) => r.key === this.report())!);
  private readonly scopeId = computed(() => this.scope() || null);

  // The server computes every report; only the one on screen is read (and read again when the inventory changes).
  protected readonly stagnant = computed(() => this.store.stagnant.data() ?? []);
  protected readonly moving = computed(() => this.store.moving.data() ?? []);
  protected readonly critical = computed(() => this.store.critical.data() ?? []);
  protected readonly expiry = computed(() => this.store.expiring.data() ?? []);

  protected readonly loading = computed(() => {
    switch (this.report()) {
      case 'stagnant':
        return this.store.stagnant.loading();
      case 'moving':
        return this.store.moving.loading();
      case 'critical':
        return this.store.critical.loading();
      case 'expiry':
        return this.store.expiring.loading();
    }
  });

  protected readonly scopeLabel = computed(() => (this.scopeId() ? this.warehouses.path(this.scopeId()) : 'جميع المستودعات'));

  constructor() {
    const reports = { stagnant: this.store.stagnant, moving: this.store.moving, critical: this.store.critical, expiry: this.store.expiring };
    const attached = new Set<string>();
    effect(() => {
      const report = this.report();
      const warehouseId = this.scopeId();
      const days = this.period();
      untracked(() => {
        // Only the report on screen is used (read, and read again when the inventory changes).
        for (const [key, other] of Object.entries(reports)) {
          if (key !== report && attached.delete(key)) other.detach();
        }
        if (!attached.has(report)) {
          attached.add(report);
          reports[report].attach();
        }
        switch (report) {
          case 'stagnant':
            return void this.store.stagnant.load({ warehouseId, days });
          case 'moving':
            return void this.store.moving.load({ warehouseId, days, limit: 15 });
          case 'critical':
            return void this.store.critical.load({ warehouseId });
          case 'expiry':
            return void this.store.expiring.load({ warehouseId, days });
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      for (const [key, report] of Object.entries(reports)) if (attached.delete(key)) report.detach();
    });
  }

  protected indent(depth: number): string {
    return depth ? '  '.repeat(depth) + '↳ ' : '';
  }

  protected print(): void {
    window.print();
  }

  protected exportCsv(): void {
    const name = `report-${this.report()}`;
    switch (this.report()) {
      case 'stagnant':
        return downloadCsv(name, ['الرمز', 'العنصر', 'الرصيد', 'القيمة', 'آخر صرف', 'أيام الركود'], this.stagnant().map((r) => [r.item.code, r.item.name, r.quantity, r.value.toFixed(2), r.lastOut ?? '—', r.idleDays]));
      case 'moving':
        return downloadCsv(name, ['الرمز', 'العنصر', 'عدد الحركات', 'كمية الدخول', 'كمية الخروج'], this.moving().map((r) => [r.item.code, r.item.name, r.count, r.inQuantity, r.outQuantity]));
      case 'critical':
        return downloadCsv(name, ['الرمز', 'العنصر', 'الرصيد', 'الحد الأدنى', 'الحد الأقصى', 'الحالة'], this.critical().map((r) => [r.item.code, r.item.name, r.stock, r.minStock, r.maxStock, r.level]));
      case 'expiry':
        return downloadCsv(name, ['الرمز', 'العنصر', 'الكمية', 'تاريخ الانتهاء', 'الأيام المتبقية', 'الدفعة'], this.expiry().map((r) => [r.item.code, r.item.name, r.quantity, r.expiryDate, r.days, r.reference]));
    }
  }
}
