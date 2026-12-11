import { MovementTotals } from '@domain/ports/stock-movements';
import { RequisitionCounts } from '@domain/ports/repositories';
import { ChangeDetectionStrategy, Component, computed, inject, effect, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { InventoryStore } from '@application/state/inventory.store';
import { InventoryReportsStore } from '@application/state/inventory-reports.store';
import { RequisitionStore } from '@application/state/warehouse.store';

import { addDays, todayIso } from '@domain/rules';
import { MoneyPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { InboundPanel } from './inbound-panel';
import { OutboundPanel } from './outbound-panel';

/** Screen 4 — warehouse movement: incoming (الوارد) and outgoing (الصادر). */
@Component({
  selector: 'app-movements-page',
  imports: [ArCountPipe, PageHeader, StatCard, Icon, MoneyPipe, InboundPanel, OutboundPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="حركة المستودع" subtitle="تسجيل الوارد وحفظ الفواتير، وتسجيل الصادر لطلبات الاحتياج والمناقلة والشطب" eyebrow="إدارة المستودعات" icon="refresh">
      <div class="segmented big">
        <button type="button" [class.active]="tab() === 'in'" (click)="setTab('in')"><app-icon name="download" [size]="16" /> القسم الأول: تسجيل الوارد</button>
        <button type="button" [class.active]="tab() === 'out'" (click)="setTab('out')"><app-icon name="upload" [size]="16" /> القسم الثاني: تسجيل الصادر</button>
      </div>
    </app-page-header>

    @let k = kpis();
    <section class="kpis">
      <app-stat-card label="وارد آخر 30 يوماً" [value]="k.inValue === null ? '…' : (k.inValue | money: true)" icon="download" tone="success" [hint]="k.inCount === null ? '' : (k.inCount | arCount: 'receipt')" />
      <app-stat-card label="صادر آخر 30 يوماً (تكلفة)" [value]="k.outValue === null ? '…' : (k.outValue | money: true)" icon="upload" tone="info" [hint]="k.outCount === null ? '' : (k.outCount | arCount: 'issue')" />
      <app-stat-card label="طلبات توريد بانتظار الاستلام" [value]="k.awaiting ?? '—'" icon="truck" [tone]="k.awaiting ? 'warning' : 'success'" />
      <app-stat-card label="طلبات احتياج مفتوحة" [value]="k.requisitions === null ? '…' : k.requisitions.toLocaleString('en')" icon="inbox" [tone]="k.overdue ? 'danger' : 'primary'" [hint]="k.overdue ? (k.overdue | arCount: 'requestLate') : ''" />
    </section>

    @if (tab() === 'in') {
      <app-inbound-panel [presetItem]="item()" [presetSupply]="supply()" />
    } @else {
      <app-outbound-panel [presetItem]="item()" />
    }
  `,
  styles: `
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .big button {
      height: 38px;
      padding: 0 18px;
    }
  `,
})
export class MovementsPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly inventory = inject(InventoryStore);
  private readonly requisitions = inject(RequisitionStore);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly tab = computed(() => (this.params().get('tab') === 'out' ? 'out' : 'in'));
  protected readonly item = computed(() => this.params().get('item'));
  protected readonly supply = computed(() => this.params().get('supply'));

  /** The last 30 days' movements, added up by the server over the whole ledger. */
  private readonly recent = signal<MovementTotals | undefined>(undefined);
  private readonly requisitionCounts = signal<RequisitionCounts | undefined>(undefined);
  private readonly reports = inject(InventoryReportsStore);
  private readonly awaitingReceipt = signal<number | undefined>(undefined);

  constructor() {
    let first = true;
    effect((onCleanup) => {
      this.inventory.revision();
      this.requisitions.revision();
      const timer = setTimeout(
        () =>
          untracked(() => {
            this.inventory.movementTotals({ from: addDays(todayIso(), -30) }).then((t) => this.recent.set(t), () => this.recent.set(undefined));
            this.requisitions.serverCounts().then((c) => this.requisitionCounts.set(c), () => this.requisitionCounts.set(undefined));
            this.reports.supplyRequests({ segment: 'awaiting' }, 1, 1).then(
              (page) => this.awaitingReceipt.set(page.counts.awaiting),
              () => this.awaitingReceipt.set(undefined),
            );
          }),
        first ? 0 : 1000,
      );
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected readonly kpis = computed(() => {
    const recent = this.recent();
    const requisitions = this.requisitionCounts();
    return {
      inCount: recent?.inCount ?? null,
      inValue: recent?.inValue ?? null,
      outCount: recent?.outCount ?? null,
      outValue: recent?.outValue ?? null,
      awaiting: this.awaitingReceipt() ?? null,
      requisitions: requisitions?.open ?? null,
      overdue: requisitions?.overdue ?? 0,
    };
  });

  protected setTab(tab: 'in' | 'out'): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab } });
  }
}
