import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, ORDER_STATUS_LABELS, ProductionOrder } from '@domain/models';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { ArDatePipe, NumPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';

/**
 * Spec 13: one production order with what is held for it. Reserve again (C22), move to production (C25, with an acknowledgement when
 * something is short), release what is left, or cancel (C26).
 */
@Component({
  selector: 'app-order-detail-page',
  imports: [RouterLink, CanDirective, PageHeader, Icon, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail-page.html',
})
export class OrderDetailPage {
  private readonly gateway = inject(ConfigurationGateway);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly id: EntityId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly statusLabels = ORDER_STATUS_LABELS;
  protected readonly order = signal<ProductionOrder | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.order.set(await this.gateway.order(this.id));
    } catch (error) {
      this.toast.error('تعذّر تحميل الأمر', error instanceof Error ? error.message : undefined);
    }
  }

  private async run(change: (order: ProductionOrder) => Promise<ProductionOrder>, failure: string, done?: string): Promise<void> {
    const order = this.order();
    if (!order || this.busy()) return;
    this.busy.set(true);
    try {
      const next = await change(order);
      this.order.set(next);
      if (done) this.toast.success(done);
      return;
    } catch (error) {
      this.toast.error(failure, error instanceof Error ? error.message : undefined);
    } finally {
      this.busy.set(false);
    }
  }

  protected reserveAgain(): Promise<void> {
    return this.run((o) => this.gateway.reserveAgain(o), 'تعذّرت إعادة الحجز', 'أُعيد الحجز من المتاح');
  }

  protected async start(): Promise<void> {
    const order = this.order();
    if (!order) return;
    let acknowledge = false;
    if (order.shortages.length) {
      acknowledge = await this.confirm.ask({
        title: 'الانتقال للإنتاج مع نقص',
        message: `في نقص بـ ${order.shortages.length} بطاقة من المواد المحجوزة. هل تؤكد الانتقال للإنتاج رغم النقص؟`,
        confirmLabel: 'تأكيد الانتقال',
      });
      if (!acknowledge) return;
    }

    await this.run((o) => this.gateway.start(o, acknowledge), 'تعذّر الانتقال للإنتاج');
    const started = this.order();
    if (started?.serials.length) this.toast.success('انتقل للإنتاج', `الأرقام التسلسلية: ${started.serials.join('، ')}`);
  }

  protected async release(): Promise<void> {
    const accepted = await this.confirm.ask({ title: 'تحرير الباقي', message: 'يعود الباقي من الحجز متاحاً، ويبقى الأمر على حاله.', confirmLabel: 'تحرير' });
    if (accepted) await this.run((o) => this.gateway.release(o), 'تعذّر التحرير', 'تحرّر الباقي من الحجز');
  }

  protected async cancel(): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'إلغاء أمر الإنتاج',
      message: 'يعود الباقي من الحجز متاحاً. وتبقى الوحدات التي أُنشئت.',
      confirmLabel: 'إلغاء الأمر',
    });
    if (accepted) await this.run((o) => this.gateway.cancel(o), 'تعذّر الإلغاء', 'أُلغي الأمر');
  }
}
