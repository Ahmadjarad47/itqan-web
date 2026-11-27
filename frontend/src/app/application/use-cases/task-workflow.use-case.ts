import { inject, Injectable } from '@angular/core';
import { EntityId } from '@domain/models';
import { InventoryStore } from '../state/inventory.store';
import { RoutingStore } from '../state/routing.store';
import { TaskStore } from '../state/task.store';

/**
 * Employee task lifecycle. The server keeps the routing operation in step: logged work raises its progress,
 * and completing an operation task completes the operation and posts its consumables to the warehouse.
 * The operation and the stock are read again once the task's change has been saved.
 */
@Injectable({ providedIn: 'root' })
export class TaskWorkflowUseCase {
  private readonly tasks = inject(TaskStore);
  private readonly routing = inject(RoutingStore);
  private readonly inventory = inject(InventoryStore);

  accept(taskId: EntityId): boolean {
    return this.tasks.transition(taskId, 'accepted');
  }

  start(taskId: EntityId): boolean {
    return this.tasks.transition(taskId, 'active');
  }

  logProgress(taskId: EntityId, completedQuantity: number, qualityOk: boolean, note: string): void {
    const task = this.tasks.addProgress(taskId, { completedQuantity, qualityOk, note });
    if (task?.operationId && task.nodeId) this.refreshOperation(task.nodeId, false);
  }

  complete(taskId: EntityId): boolean {
    const task = this.tasks.find(taskId);
    if (!task || !this.tasks.transition(taskId, 'completed')) return false;
    if (task.operationId && task.nodeId) this.refreshOperation(task.nodeId, true);
    return true;
  }

  private refreshOperation(nodeId: EntityId, stockMoved: boolean): void {
    void this.tasks
      .settled()
      .then(() => this.routing.reloadNode(nodeId))
      .then(() => (stockMoved ? this.inventory.reload() : undefined))
      .catch(() => undefined);
  }
}
