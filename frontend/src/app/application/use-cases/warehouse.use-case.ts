import { inject, Injectable } from '@angular/core';
import { EntityId, IsoDate, PurchaseAward, PurchaseRequest, PurchaseStageKey } from '@domain/models';
import { RequisitionIssueLine } from '@domain/ports/repositories';
import { isStageDone, todayIso } from '@domain/rules';
import { InventoryStore, ReceiptInput } from '../state/inventory.store';
import { PurchaseStore } from '../state/purchase.store';
import { RequisitionStore } from '../state/warehouse.store';

export type { RequisitionIssueLine };

/** Warehouse flows that span several stores. */
@Injectable({ providedIn: 'root' })
export class WarehouseUseCase {
  private readonly inventory = inject(InventoryStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly requisitions = inject(RequisitionStore);

  /** Supply requests that passed quality control and wait to be received (screen 3 → screen 4). */
  awaitingReceipt() {
    return this.purchases.sorted().filter((r) => (!isStageDone(r, 'warehouseReceipt') && !!this.receivableAward(r)) || this.legacyAwaiting(r));
  }

  /** The next award of a request whose goods arrived and passed their check (or whose check was skipped) and is not in stock yet. */
  receivableAward(request: PurchaseRequest): PurchaseAward | undefined {
    const skipped = (key: PurchaseStageKey) => request.stages.find((s) => s.key === key)?.skipped ?? false;
    return request.awards.find(
      (a) => !a.receivedOn && a.qualityResult !== 'failed' && (a.arrivedOn || skipped('delivered')) && (a.qualityResult === 'passed' || skipped('qualityControl')),
    );
  }

  /** A request without awards that passed quality control (part 06 data). */
  private legacyAwaiting(r: PurchaseRequest): boolean {
    return !r.awards.length && r.qualityResult === 'passed' && isStageDone(r, 'qualityControl') && !isStageDone(r, 'warehouseReceipt');
  }

  /**
   * Records an incoming quantity. When it comes from a supply request, that request's
   * final stage («الاستلام في المستودع») is closed at the same time.
   */
  async receive(input: ReceiptInput): Promise<boolean> {
    const request = this.purchases.find(input.purchaseId);
    const award = request ? this.receivableAward(request) : undefined;
    if (request && award) {
      // One supplier's goods at a time; the server posts the stock at the quote's price.
      this.purchases.receiveAward(request.id, award.id, input.date);
      await this.purchases.settled();
      await this.inventory.refresh(input.materialId);
      return this.purchases.find(request.id)?.awards.find((a) => a.id === award.id)?.receivedOn != null;
    }
    if (request && !isStageDone(request, 'warehouseReceipt')) {
      // The server posts the receipt itself when this last stage closes (quantity, price and warehouse of the request).
      this.purchases.updateStage(request.id, 'warehouseReceipt', { done: true, date: input.date });
      await this.purchases.settled();
      await this.inventory.refresh(input.materialId);
      return isStageDone(this.purchases.find(request.id) ?? request, 'warehouseReceipt');
    }
    return !!(await this.inventory.receive(input));
  }

  /** Issues the prepared lines of a requisition from the places chosen; the server posts the stock and closes it. */
  async issueRequisition(requisitionId: EntityId, lines: readonly RequisitionIssueLine[], date: IsoDate = todayIso()): Promise<boolean> {
    const posted = lines.filter((line) => line.quantity > 0);
    const issued = await this.requisitions.issue(requisitionId, date, posted);
    if (issued) await Promise.all([...new Set(posted.map((line) => line.materialId))].map((id) => this.inventory.refresh(id)));
    return issued;
  }
}
