import { inject, Injectable } from '@angular/core';
import { EntityId, PurchaseStageKey, QualityResult } from '@domain/models';
import { canToggleStage, findStage, Guard, todayIso } from '@domain/rules';
import { InventoryStore } from '../state/inventory.store';
import { PurchaseStore } from '../state/purchase.store';

/**
 * The ten-stage purchase flow. The server enforces the order and the rules; the checks here only give the screen an answer
 * before the call. The warehouse receipt posts the stock on the server, so the cards and movements are read again after it.
 */
@Injectable({ providedIn: 'root' })
export class PurchaseWorkflowUseCase {
  private readonly purchases = inject(PurchaseStore);
  private readonly inventory = inject(InventoryStore);

  /** Advances or reopens a stage of the status machine. */
  toggleStage(requestId: EntityId, key: PurchaseStageKey): Guard {
    const request = this.purchases.find(requestId);
    if (!request) return { allowed: false };
    const guard = canToggleStage(request, key);
    if (!guard.allowed) return guard;

    const stage = findStage(request, key)!;
    const done = !stage.done;
    this.purchases.updateStage(requestId, key, { done, date: done ? (stage.date ?? todayIso()) : stage.date });

    if (key === 'warehouseReceipt' && done) {
      void this.purchases.settled().then(() => this.readReceivedCard(requestId).catch(() => undefined));
    }
    return guard;
  }

  /** The card the receipt posted to; for a component it may be one the server has just opened. */
  private async readReceivedCard(requestId: EntityId): Promise<void> {
    const materialId = this.purchases.find(requestId)?.materialId;
    if (!materialId) {
      this.inventory.changed();
      return;
    }
    await this.inventory.ensure(materialId);
    await this.inventory.refresh(materialId);
  }

  /** Approves a quote as the MCDM winner: sets supplier and price. */
  selectQuote(requestId: EntityId, quoteId: EntityId): void {
    this.purchases.chooseQuote(requestId, quoteId);
  }

  recordQuality(requestId: EntityId, result: QualityResult | null): void {
    const corrective = result === 'failed' ? (this.purchases.find(requestId)?.correctiveAction ?? '') : '';
    this.purchases.setQuality(requestId, result, corrective);
  }
}
