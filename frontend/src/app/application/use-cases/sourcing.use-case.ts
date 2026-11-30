import { inject, Injectable } from '@angular/core';
import { EntityId, PurchaseRequest, SourcingDecision } from '@domain/models';
import { BomStore } from '../state/bom.store';
import { PurchaseStore } from '../state/purchase.store';

export interface SourcingOutcome {
  readonly decision: SourcingDecision | null;
  readonly createdPurchase?: PurchaseRequest;
  readonly keptPurchase?: PurchaseRequest;
}

/**
 * Make-or-buy decision. On the server BUY opens (or keeps) the component's purchase request and MAKE or no decision drops it
 * while none of its stages is done; the purchases are read again to show what happened.
 */
@Injectable({ providedIn: 'root' })
export class SourcingUseCase {
  private readonly bom = inject(BomStore);
  private readonly purchases = inject(PurchaseStore);

  async decide(nodeId: EntityId, decision: SourcingDecision | null): Promise<SourcingOutcome> {
    const node = this.bom.find(nodeId);
    if (!node) return { decision: null };
    await this.purchases.loadForNode(nodeId).catch(() => undefined);
    const before = this.purchases.byNode().get(nodeId);
    this.bom.update(nodeId, { decision });
    await this.bom.settled();
    await this.purchases.loadForNode(nodeId).catch(() => undefined);
    const after = this.purchases.byNode().get(nodeId);
    if (decision === 'buy') return after && !before ? { decision, createdPurchase: after } : { decision, keptPurchase: after ?? before };
    return after ? { decision, keptPurchase: after } : { decision };
  }
}
