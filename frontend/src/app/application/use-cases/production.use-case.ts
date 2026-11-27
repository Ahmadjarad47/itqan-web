import { inject, Injectable } from '@angular/core';
import { EntityId } from '@domain/models';
import { RoutingStore } from '../state/routing.store';

/**
 * Operation completion and quality control. The server keeps the rules: the finish date and the on-time flag follow the
 * completion, the consumables are posted to the warehouse once, and a rejection reopens the operations from the rework step.
 */
@Injectable({ providedIn: 'root' })
export class ProductionUseCase {
  private readonly routing = inject(RoutingStore);

  /** Marks an operation as executed (or reopens it). */
  setCompleted(operationId: EntityId, completed: boolean): void {
    const op = this.routing.find(operationId);
    if (!op) return;
    this.routing.update(operationId, completed ? { completed: true } : { completed: false, actualFinish: null });
  }

  /** QC rejection sends the work back to the selected sequence. */
  async rejectQuality(operationId: EntityId, reworkSequence: number, note: string): Promise<void> {
    const op = this.routing.find(operationId);
    if (!op) return;
    this.routing.update(operationId, { qcStatus: 'rejected', qcNote: note, reworkSequence, completed: false });
    await this.routing.settled();
    await this.routing.reloadNode(op.nodeId);
  }
}
