import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { EntityId } from '@domain/models';
import { AuthorizationService } from '../auth/authorization.service';
import { TaskStore } from './task.store';

const REFRESH_DELAY_MS = 1000;

/**
 * The number of open tasks on each component and below it, as the server counts them: one read per project whose tree is
 * on screen, shared by all its components and read again after tasks change.
 */
@Injectable({ providedIn: 'root' })
export class NodeTaskCounts {
  private readonly tasks = inject(TaskStore);
  private readonly auth = inject(AuthorizationService);
  private readonly counts = signal<ReadonlyMap<EntityId, ReadonlyMap<EntityId, number>>>(new Map());
  private readonly wanted = new Set<EntityId>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    let first = true;
    effect(() => {
      this.tasks.revision();
      if (first) {
        first = false;
        return;
      }
      clearTimeout(this.timer);
      this.timer = setTimeout(() => untracked(() => this.wanted.forEach((id) => void this.read(id))), REFRESH_DELAY_MS);
    });
  }

  open(projectId: EntityId, nodeId: EntityId): number {
    return this.counts().get(projectId)?.get(nodeId) ?? 0;
  }

  need(projectId: EntityId): void {
    if (this.wanted.has(projectId) || !this.auth.canAny(['tasks.manage', 'tasks.own'])) return;
    this.wanted.add(projectId);
    void this.read(projectId);
  }

  private async read(projectId: EntityId): Promise<void> {
    try {
      const rows = await this.tasks.nodeCounts(projectId);
      this.counts.update((all) => new Map(all).set(projectId, new Map(rows.map((row) => [row.nodeId, row.open]))));
    } catch {
      this.wanted.delete(projectId); // asked again next time
    }
  }
}
