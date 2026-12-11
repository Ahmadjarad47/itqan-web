import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { PurchaseStore } from '@application/state/purchase.store';
import { SupplierStore } from '@application/state/supplier.store';
import { WarehouseStore } from '@application/state/warehouse.store';
import { PurchaseWorkflowUseCase } from '@application/use-cases/purchase-workflow.use-case';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, PurchaseAward, PurchaseRequest, QualityResult, UNIT_LABELS } from '@domain/models';
import { awardedQuantity, todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';
import { SubFiles } from '../shared/sub-files';

/** The step of the flow an awards table serves (spec 11): each one shows what that stage records for every supplier. */
export type AwardStep = 'decision' | 'order' | 'eta' | 'arrival' | 'quality' | 'receipt';

/**
 * One table per stage, one row per supplier: the quantity each is given, its purchase order, delivery dates, arrival, quality check
 * and transfer into the warehouse. A supplier's goods move on their own, so each row is saved on its own.
 */
@Component({
  selector: 'app-awards-panel',
  imports: [ArCountPipe, Icon, MoneyPipe, NumPipe, ArDatePipe, SubFiles],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = request();
    @switch (step()) {
      @case ('decision') {
        <div class="summary">
          <span>كمية الطلب <b class="num">{{ r.quantity | num }} {{ unit() }}</b></span>
          <span class="ok">المرسّى <b class="num">{{ awarded() | num }}</b></span>
          @if (r.awards.length) {
            <span [class.late]="r.uncoveredQuantity > 0">غير مغطّى <b class="num">{{ r.uncoveredQuantity | num }}</b></span>
          }
        </div>
        @if (r.quotes.length) {
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>المورد</th>
                  <th>سعر الوحدة</th>
                  <th>الكمية الممكنة</th>
                  <th>كمية الترسية</th>
                  <th>القيمة</th>
                </tr>
              </thead>
              <tbody>
                @for (q of r.quotes; track q.id) {
                  @let share = given(q.id);
                  <tr [class.selected]="share > 0">
                    <td>
                      <strong>{{ suppliers.find(q.supplierId)?.name ?? '—' }}</strong>
                      @if (q.offeredQuantity < r.quantity) {
                        <span class="badge">جزئي</span>
                      }
                    </td>
                    <td class="num">{{ q.unitPrice | money }}</td>
                    <td class="num">{{ q.offeredQuantity | num }}</td>
                    <td>
                      <input
                        class="input input--sm qty num"
                        type="number"
                        min="0"
                        [max]="q.offeredQuantity"
                        step="any"
                        [value]="share || ''"
                        placeholder="0"
                        [disabled]="locked()"
                        (change)="setQuantity(q.id, $any($event.target).value)"
                      />
                    </td>
                    <td class="num">{{ q.unitPrice * share | money }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="foot subtle">اكتب لكل مورد الكمية التي يوردها (صفر = بدون ترسية). يمكن اختيار أكثر من مورد بكميات مختلفة، وسيكون لكل مورد أمر شراء وموعد تسليم خاص به.</p>
        } @else {
          <p class="subtle">أدخل عروض الأسعار أولاً.</p>
        }
      }

      @default {
        @if (r.awards.length) {
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>المورد</th>
                  <th>الكمية</th>
                  @switch (step()) {
                    @case ('order') {
                      <th>رقم أمر الشراء</th>
                      <th>التاريخ</th>
                      <th>ملاحظات</th>
                      <th>ملفات</th>
                    }
                    @case ('eta') {
                      <th>الموعد المقدر</th>
                      <th>الموعد المعدّل</th>
                      <th>سبب التعديل</th>
                    }
                    @case ('arrival') {
                      <th>تاريخ الوصول</th>
                      <th>ملاحظات</th>
                      <th>ملفات</th>
                    }
                    @case ('quality') {
                      <th>النتيجة</th>
                      <th>تاريخ الفحص</th>
                      <th>ملاحظات / الإجراء التصحيحي</th>
                      <th>ملفات</th>
                    }
                    @case ('receipt') {
                      <th>الحالة</th>
                    }
                  }
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (a of r.awards; track a.id) {
                  <tr [class.selected]="!!a.receivedOn" [class.late]="a.delayed">
                    <td><strong>{{ suppliers.find(a.supplierId)?.name ?? '—' }}</strong></td>
                    <td class="num">{{ a.quantity | num }}</td>
                    @switch (step()) {
                      @case ('order') {
                        <td class="num">
                          @if (a.poNumber) {
                            <span class="badge badge--primary ltr">{{ a.poNumber }}</span>
                          } @else {
                            <small class="subtle">يُولَّد عند الحفظ</small>
                          }
                        </td>
                        <td><input #date class="input input--sm" type="date" [value]="a.poDate ?? ''" [disabled]="!!a.receivedOn" /></td>
                        <td><input #note class="input input--sm" [value]="a.poNote" [disabled]="!!a.receivedOn" /></td>
                        <td><app-sub-files [requestId]="r.id" stage="poCreated" [subId]="a.id" /></td>
                        <td>
                          <button type="button" class="btn btn--sm btn--primary" [disabled]="!!a.receivedOn" (click)="saveOrder(a, date.value, note.value)">
                            {{ a.poNumber ? 'حفظ' : 'إصدار أمر الشراء' }}
                          </button>
                        </td>
                      }
                      @case ('eta') {
                        <td><input #eta class="input input--sm" type="date" [value]="a.eta ?? ''" [disabled]="!!a.receivedOn" /></td>
                        <td>
                          <input #revised class="input input--sm" type="date" [value]="a.revisedEta ?? ''" [disabled]="!!a.receivedOn || !a.eta" />
                          @if (a.etaDriftDays > 0) {
                            <small class="late num">+{{ a.etaDriftDays | arCount: 'day' }}</small>
                          }
                        </td>
                        <td><input #reason class="input input--sm" placeholder="مطلوب عند تغيير الموعد المعدّل" [disabled]="!!a.receivedOn" /></td>
                        <td>
                          <button type="button" class="btn btn--sm btn--primary" [disabled]="!!a.receivedOn" (click)="saveEta(a, eta.value, revised.value, reason.value)">حفظ</button>
                        </td>
                      }
                      @case ('arrival') {
                        <td><input #arrived class="input input--sm" type="date" [value]="a.arrivedOn ?? ''" [disabled]="!!a.receivedOn" /></td>
                        <td><input #arrivalNote class="input input--sm" [value]="a.arrivalNote" [disabled]="!!a.receivedOn" /></td>
                        <td><app-sub-files [requestId]="r.id" stage="delivered" [subId]="a.id" /></td>
                        <td>
                          <button type="button" class="btn btn--sm btn--primary" [disabled]="!!a.receivedOn" (click)="saveArrival(a, arrived.value, arrivalNote.value)">حفظ</button>
                        </td>
                      }
                      @case ('quality') {
                        <td>
                          <select #result class="select input--sm" [disabled]="!!a.receivedOn">
                            <option value="" [selected]="!a.qualityResult">—</option>
                            <option value="passed" [selected]="a.qualityResult === 'passed'">إيجابية</option>
                            <option value="failed" [selected]="a.qualityResult === 'failed'">سلبية</option>
                          </select>
                        </td>
                        <td><input #checked class="input input--sm" type="date" [value]="a.qualityDate ?? ''" [disabled]="!!a.receivedOn" /></td>
                        <td>
                          <input #qualityNote class="input input--sm" placeholder="ملاحظات" [value]="a.qualityNote" [disabled]="!!a.receivedOn" />
                          <input #action class="input input--sm" placeholder="الإجراء التصحيحي (للنتيجة السلبية)" [value]="a.correctiveAction" [disabled]="!!a.receivedOn" />
                        </td>
                        <td><app-sub-files [requestId]="r.id" stage="qualityControl" [subId]="a.id" /></td>
                        <td>
                          <button
                            type="button"
                            class="btn btn--sm btn--primary"
                            [disabled]="!!a.receivedOn"
                            (click)="saveQuality(a, result.value, checked.value, qualityNote.value, action.value)"
                          >
                            حفظ
                          </button>
                        </td>
                      }
                      @case ('receipt') {
                        <td>
                          @if (a.receivedOn) {
                            <span class="badge badge--success"><app-icon name="check" [size]="12" /> استُلمت {{ a.receivedOn | arDate: 'short' }}</span>
                          } @else if (a.qualityResult === 'failed') {
                            <span class="badge badge--danger">مرفوضة بالجودة</span>
                          } @else {
                            <span class="badge">بانتظار التحويل</span>
                          }
                        </td>
                        <td>
                          <button type="button" class="btn btn--sm btn--primary" [disabled]="!!a.receivedOn || !canReceive()" (click)="receive(a)">
                            <app-icon name="warehouse" [size]="14" /> تحويل للمستودع
                          </button>
                        </td>
                      }
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (step() === 'eta' && r.etaRevisions.length) {
            <details class="revisions">
              <summary>سجل تعديلات الموعد ({{ r.etaRevisions.length }})</summary>
              <ul>
                @for (v of r.etaRevisions; track v.id) {
                  <li>
                    <b>{{ suppliers.find(supplierOf(v.awardId))?.name ?? '—' }}</b>:
                    {{ v.previousDate ? (v.previousDate | arDate: 'short') : '—' }} ← {{ v.newDate ? (v.newDate | arDate: 'short') : '—' }}
                    · {{ v.reason }}
                  </li>
                }
              </ul>
            </details>
          }
          @if (step() === 'receipt') {
            @if (!r.warehouseId) {
              <label class="field warehouse">
                <span class="field__label">المستودع المستلِم</span>
                <select class="select input--sm" (change)="setWarehouse($any($event.target).value)">
                  <option value="">اختر المستودع...</option>
                  @for (w of warehouses.sorted(); track w.id) {
                    <option [value]="w.id">{{ w.name }}</option>
                  }
                </select>
              </label>
            }
            <p class="foot subtle">يدخل كل مورد المخزون وحده بكميته وسعر عرضه، وتُغلق المرحلة والطلب عند تحويل آخر مورد.</p>
          }
        } @else {
          <p class="subtle">لا توجد ترسية على الطلب بعد. اختر المورد أو الموردين في مرحلة «قرار المورد»، أو تخطَّ هذه المرحلة.</p>
        }
      }
    }
  `,
  styles: `
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      margin-bottom: 10px;
      font-size: 12.5px;
      color: var(--text-muted);
      .ok b {
        color: var(--success);
      }
    }
    .late,
    tr.late td:first-child {
      color: var(--danger);
    }
    tr.selected td {
      background: var(--success-soft);
    }
    .qty {
      width: 90px;
    }
    td input + input {
      margin-top: 4px;
    }
    .revisions {
      margin-top: 10px;
      font-size: 12.5px;
      ul {
        margin: 6px 0 0;
        padding-inline-start: 18px;
      }
    }
    .warehouse {
      max-width: 280px;
      margin-top: 10px;
    }
    .foot {
      margin-top: 8px;
      font-size: 12px;
    }
  `,
})
export class AwardsPanel {
  private readonly purchases = inject(PurchaseStore);
  private readonly workflow = inject(PurchaseWorkflowUseCase);
  private readonly toast = inject(ToastService);
  protected readonly suppliers = inject(SupplierStore);
  protected readonly warehouses = inject(WarehouseStore);

  readonly request = input.required<PurchaseRequest>();
  readonly step = input.required<AwardStep>();

  protected readonly unit = computed(() => UNIT_LABELS[this.request().unit]);
  protected readonly awarded = computed(() => this.request().awards.reduce((sum, a) => sum + a.quantity, 0));
  /** The awards stop changing once an order is out or goods were received (the server refuses it too). */
  protected readonly locked = computed(
    () => this.request().awards.some((a) => !!a.receivedOn) || (this.request().stages.find((s) => s.key === 'poCreated')?.done ?? false),
  );
  protected readonly canReceive = computed(() => !!this.request().warehouseId);

  protected given(quoteId: EntityId): number {
    return awardedQuantity(this.request(), quoteId);
  }

  protected supplierOf(awardId: EntityId | null): EntityId | null {
    return this.request().awards.find((a) => a.id === awardId)?.supplierId ?? null;
  }

  protected setQuantity(quoteId: EntityId, value: string): void {
    const quantity = Number(value) || 0;
    const quote = this.request().quotes.find((q) => q.id === quoteId);
    if (quote && quantity > quote.offeredQuantity) {
      this.toast.warning('الكمية أكبر من المعروضة', `هذا المورد يعرض ${quote.offeredQuantity} فقط`);
      return;
    }
    const others = this.request().awards.filter((a) => a.quoteId !== quoteId).reduce((sum, a) => sum + a.quantity, 0);
    if (others + quantity > this.request().quantity) {
      this.toast.warning('مجموع الترسية يتجاوز كمية الطلب');
      return;
    }
    this.workflow.setQuoteAward(this.request().id, quoteId, quantity);
  }

  protected saveOrder(award: PurchaseAward, date: string, note: string): void {
    this.purchases.setOrder(this.request().id, award.id, date || award.poDate || todayIso(), note.trim());
  }

  protected saveEta(award: PurchaseAward, eta: string, revised: string, reason: string): void {
    if (!eta) {
      this.toast.warning('حدد الموعد المقدر');
      return;
    }
    const revisedEta = revised || null;
    if (revisedEta !== award.revisedEta && !reason.trim()) {
      this.toast.warning('اكتب سبب تعديل الموعد');
      return;
    }
    this.purchases.setAwardEta(this.request().id, award.id, eta, revisedEta, reason.trim());
  }

  protected saveArrival(award: PurchaseAward, date: string, note: string): void {
    this.purchases.setArrival(this.request().id, award.id, date || null, note.trim());
  }

  protected saveQuality(award: PurchaseAward, result: string, date: string, note: string, action: string): void {
    const value = (result || null) as QualityResult | null;
    if (value === 'failed' && !action.trim()) {
      this.toast.warning('اكتب الإجراء التصحيحي', 'مطلوب عند النتيجة السلبية');
      return;
    }
    this.purchases.setAwardQuality(this.request().id, award.id, value, date || null, note.trim(), action.trim());
    if (value === 'failed') this.toast.warning('نتيجة الجودة سلبية', 'لن يُسمح بتحويل هذه الشحنة إلى المستودع');
  }

  protected setWarehouse(id: string): void {
    if (id) this.purchases.update(this.request().id, { warehouseId: id });
  }

  protected receive(award: PurchaseAward): void {
    this.workflow.receiveAward(this.request().id, award.id);
    this.toast.success('تم تحويل الشحنة إلى المستودع', this.suppliers.find(award.supplierId)?.name);
  }
}
