import { inject, Injectable } from '@angular/core';
import { EntityId, PurchaseStageKey, QualityResult } from '@domain/models';
import { canSkipStage, canToggleStage, findStage, Guard, todayIso } from '@domain/rules';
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

  /** Advances or reopens a stage of the status machine. With `skip` the stage is completed without its preconditions. */
  toggleStage(requestId: EntityId, key: PurchaseStageKey, skip = false): Guard {
    const request = this.purchases.find(requestId);
    if (!request) return { allowed: false };
    const stage = findStage(request, key)!;
    const guard = skip && !stage.done ? canSkipStage(request, key) : canToggleStage(request, key);
    if (!guard.allowed) return guard;

    const done = !stage.done;
    this.purchases.updateStage(requestId, key, { done, date: done ? (stage.date ?? todayIso()) : stage.date }, skip && done);
    return guard;
  }

  /** Transfers one supplier's goods into the warehouse and reads the card they went to. */
  receiveAward(requestId: EntityId, awardId: EntityId): void {
    this.purchases.receiveAward(requestId, awardId, todayIso());
    void this.purchases.settled().then(() => this.readReceivedCard(requestId).catch(() => undefined));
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

  /** Awards a quote the rest of the request (up to what it offers), or takes its award away. */
  toggleAward(requestId: EntityId, quoteId: EntityId): void {
    const request = this.purchases.find(requestId);
    if (!request) return;
    const kept = request.awards.filter((a) => a.quoteId !== quoteId).map((a) => ({ quoteId: a.quoteId, quantity: a.quantity }));
    if (kept.length === request.awards.length) {
      const quote = request.quotes.find((q) => q.id === quoteId);
      const rest = request.quantity - kept.reduce((sum, a) => sum + a.quantity, 0);
      const quantity = Math.min(quote?.offeredQuantity ?? 0, rest);
      if (!quote || quantity <= 0) return;
      kept.push({ quoteId, quantity });
    }
    this.purchases.setAwards(requestId, kept);
  }

  /** Sets the quantity given to one quote: above zero awards (or resizes) it, zero takes its award away. */
  setQuoteAward(requestId: EntityId, quoteId: EntityId, quantity: number): void {
    const request = this.purchases.find(requestId);
    if (!request) return;
    const others = request.awards.filter((a) => a.quoteId !== quoteId).map((a) => ({ quoteId: a.quoteId, quantity: a.quantity }));
    this.purchases.setAwards(requestId, quantity > 0 ? [...others, { quoteId, quantity }] : others);
  }

  /** For a request without awards. */
  recordQuality(requestId: EntityId, result: QualityResult | null): void {
    const corrective = result === 'failed' ? (this.purchases.find(requestId)?.correctiveAction ?? '') : '';
    this.purchases.setQuality(requestId, result, corrective);
  }
}
