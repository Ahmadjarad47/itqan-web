import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '@core/feedback/toast.service';
import {
  ORDER_STATUS_LABELS,
  Paged,
  ProductionOrderRow,
  ProductionOrderStatus,
  ProductionUnit,
  SerialPart,
} from '@domain/models';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { ArDatePipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';

type Tab = 'orders' | 'units';

/** Spec 13: production orders (signed contracts) and the serial units they made ("products in production"). */
@Component({
  selector: 'app-orders-page',
  imports: [RouterLink, PageHeader, Icon, Modal, EmptyState, Pager, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders-page.html',
})
export class OrdersPage {
  private readonly gateway = inject(ConfigurationGateway);
  private readonly toast = inject(ToastService);

  protected readonly statusLabels = ORDER_STATUS_LABELS;
  protected readonly statuses = Object.keys(ORDER_STATUS_LABELS) as ProductionOrderStatus[];
  protected readonly pageSize = 10;

  protected readonly tab = signal<Tab>('orders');
  protected readonly status = signal<ProductionOrderStatus | ''>('');
  protected readonly search = signal('');
  protected readonly orderPage = signal(1);
  protected readonly unitPage = signal(1);
  protected readonly orders = signal<Paged<ProductionOrderRow> | null>(null);
  protected readonly units = signal<Paged<ProductionUnit> | null>(null);
  protected readonly loading = signal(false);

  protected readonly partsFor = signal<ProductionUnit | null>(null);
  protected readonly partsOpen = signal(false);
  protected readonly parts = signal<readonly SerialPart[]>([]);

  constructor() {
    void this.load();
  }

  protected setTab(tab: Tab): void {
    this.tab.set(tab);
    void this.load();
  }

  protected setStatus(value: string): void {
    this.status.set(value as ProductionOrderStatus | '');
    this.orderPage.set(1);
    void this.load();
  }

  protected setSearch(value: string): void {
    this.search.set(value);
    this.orderPage.set(1);
    void this.load();
  }

  protected goTo(page: number): void {
    if (this.tab() === 'orders') this.orderPage.set(page);
    else this.unitPage.set(page);
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      if (this.tab() === 'orders') {
        this.orders.set(
          await this.gateway.orders({ status: this.status() || undefined, q: this.search().trim() || undefined, page: this.orderPage(), pageSize: this.pageSize }),
        );
      } else {
        this.units.set(await this.gateway.units({ page: this.unitPage(), pageSize: this.pageSize }));
      }
    } catch (error) {
      this.toast.error('تعذّر التحميل', error instanceof Error ? error.message : undefined);
    } finally {
      this.loading.set(false);
    }
  }

  protected async showParts(unit: ProductionUnit): Promise<void> {
    this.partsFor.set(unit);
    this.parts.set([]);
    this.partsOpen.set(true);
    try {
      this.parts.set(await this.gateway.unitParts(unit.id));
    } catch (error) {
      this.toast.error('تعذّر تحميل القطع', error instanceof Error ? error.message : undefined);
    }
  }
}
