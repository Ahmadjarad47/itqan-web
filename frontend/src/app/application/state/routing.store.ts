import { computed, inject, Injectable } from '@angular/core';
import { EntityId, RoutingOperation, Workstation } from '@domain/models';
import { OperationDraft, OperationRepository, WorkstationRepository } from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

export type WorkstationDraft = Omit<Workstation, 'id' | 'version'>;

@Injectable({ providedIn: 'root' })
export class WorkstationStore extends RemoteEntityStore<Workstation> {
  protected readonly repository = inject(WorkstationRepository);
  protected override readonly feedsReports = true;

  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code)));

  operationCounts(): Promise<ReadonlyMap<EntityId, number>> {
    return (this.repository as WorkstationRepository).operationCounts();
  }

  create(data: WorkstationDraft): Promise<Workstation> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<WorkstationDraft>): void {
    this.edit(id, changes);
  }

  /** The server refuses a workstation that operations still use: its message is shown and the list is read again. */
  remove(id: EntityId): Promise<boolean> {
    return this.drop((w) => w.id === id);
  }
}

@Injectable({ providedIn: 'root' })
export class RoutingStore extends RemoteEntityStore<RoutingOperation, OperationDraft> {
  protected readonly repository = inject(OperationRepository);
  protected override readonly feedsReports = true;
  protected override readonly customFieldEntity = 'operation' as const;

  protected override normalize(op: RoutingOperation): RoutingOperation {
    return { ...op, departmentId: op.departmentId ?? null, companyHourlyRate: op.companyHourlyRate ?? 0 };
  }

  readonly byNode = computed(() => {
    const map = new Map<EntityId, RoutingOperation[]>();
    for (const op of this.all()) {
      const list = map.get(op.nodeId) ?? [];
      list.push(op);
      map.set(op.nodeId, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.sequence - b.sequence);
    return map as ReadonlyMap<EntityId, readonly RoutingOperation[]>;
  });

  forNode(nodeId: EntityId): readonly RoutingOperation[] {
    return this.byNode().get(nodeId) ?? [];
  }

  /** Adds an operation after the component's last one; the server picks the sequence and dates. */
  createBlank(nodeId: EntityId): Promise<RoutingOperation> {
    return this.add({ nodeId });
  }

  update(id: EntityId, changes: Partial<Omit<RoutingOperation, 'id' | 'nodeId' | 'version'>>): RoutingOperation | undefined {
    return this.command(id, changes, (latest) => this.repository.updateFields(latest, changes));
  }

  /** The components whose routes screens have read. */
  private readonly openedNodes = new Set<EntityId>();

  /** Routes are never read all together: loading again re-reads the opened ones. */
  protected override async fetchAll(): Promise<RoutingOperation[]> {
    return (await Promise.all([...this.openedNodes].map((id) => this.repository.forNode(id)))).flat();
  }

  override reset(): void {
    this.openedNodes.clear();
    super.reset();
  }

  /** Reads one component's route (also after a quality rejection, which reopens other operations on the server). */
  async reloadNode(nodeId: EntityId): Promise<void> {
    await this.settled();
    const fresh = await this.repository.forNode(nodeId);
    this.openedNodes.add(nodeId);
    this.state.update((items) => [...items.filter((op) => op.nodeId !== nodeId), ...fresh.map((op) => this.normalize(op))]);
    this.reportsChanged();
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((op) => op.id === id);
  }

  /** The server removed these components' routes with them: drop them from the screen only. */
  removeForNodes(nodeIds: readonly EntityId[]): void {
    const ids = new Set(nodeIds);
    this.state.update((items) => items.filter((op) => !ids.has(op.nodeId)));
  }
}
