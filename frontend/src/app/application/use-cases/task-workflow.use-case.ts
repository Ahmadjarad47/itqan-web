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
    if (task?.operationId && task.nodeId) this.refreshOperation(task.nodeId, null);
  }

  complete(taskId: EntityId): boolean {
    const task = this.tasks.find(taskId);
    if (!task || !this.tasks.transition(taskId, 'completed')) return false;
    if (task.operationId && task.nodeId) this.refreshOperation(task.nodeId, task.operationId);
    return true;
  }

  /** `completed` names the operation that was just finished: the server then posted its consumables. */
  private refreshOperation(nodeId: EntityId, completed: EntityId | null): void {
    void this.tasks
      .settled()
      .then(() => this.routing.reloadNode(nodeId))
      .then(() => (completed ? this.readConsumedCards(completed) : undefined))
      .catch(() => undefined);
  }

  private async readConsumedCards(operationId: EntityId): Promise<void> {
    const used = this.routing.find(operationId)?.consumables.map((usage) => usage.materialId) ?? [];
    await Promise.all([...new Set(used)].map((id) => this.inventory.refresh(id)));
    this.inventory.changed();
  }
}
