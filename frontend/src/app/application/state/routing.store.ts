import { computed, inject, Injectable, signal } from '@angular/core';
import { EntityId, IsoDate, LineStation, LineStationPick, OperationGroup, ProductionLine, RoutingOperation, StationOperation, Workstation } from '@domain/models';
import {
  LineDraft,
  LineRepository,
  OperationDraft,
  OperationRepository,
  StationOperationDraft,
  StationOperationRepository,
  WorkstationDraft,
  WorkstationRepository,
} from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

export type { LineDraft, StationOperationDraft, WorkstationDraft };

/** Part 21: the operations usually done on each station, edited row by row in their own table. */
@Injectable({ providedIn: 'root' })
export class StationOperationStore extends RemoteEntityStore<StationOperation, StationOperationDraft> {
  protected readonly repository = inject(StationOperationRepository);

  /** By station code, then the station's order. */
  readonly sorted = computed(() =>
    [...this.all()].sort((a, b) => a.workstationCode.localeCompare(b.workstationCode) || a.workstationId.localeCompare(b.workstationId) || a.order - b.order),
  );

  /** How many operations each station has. */
  readonly countByStation = computed(() => {
    const counts = new Map<EntityId, number>();
    for (const op of this.all()) counts.set(op.workstationId, (counts.get(op.workstationId) ?? 0) + 1);
    return counts as ReadonlyMap<EntityId, number>;
  });

  /** Added at the end of its station's list. */
  create(data: StationOperationDraft): Promise<StationOperation> {
    return this.add(data);
  }

  /** Another station moves it to the end of that station's list: the list is read again for the new order. */
  async update(id: EntityId, changes: Partial<StationOperationDraft>): Promise<void> {
    const moved = changes.workstationId !== undefined && changes.workstationId !== this.find(id)?.workstationId;
    this.edit(id, changes);
    await this.settled();
    if (moved) await this.load();
  }

  /** One place up or down; its neighbour moves too, so the list is read again. */
  async move(id: EntityId, step: -1 | 1): Promise<void> {
    await this.settled();
    const current = this.find(id);
    if (!current) return;
    await (this.repository as StationOperationRepository).move(current, step);
    await this.load();
  }

  /** S12: copies operations of another station to this one (the originals stay), then reads the list again. Returns how many were copied. */
  async copy(workstationId: EntityId, operationIds: readonly EntityId[]): Promise<number> {
    if (!operationIds.length) return 0;
    await this.settled();
    const copies = await (this.repository as StationOperationRepository).copy(workstationId, operationIds);
    await this.load();
    return copies.length;
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((o) => o.id === id);
  }
}

/** Production lines (spec 12): added by the user, with stations placed under them. */
@Injectable({ providedIn: 'root' })
export class LineStore extends RemoteEntityStore<ProductionLine, LineDraft> {
  protected readonly repository = inject(LineRepository);

  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code)));

  create(data: LineDraft): Promise<ProductionLine> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<LineDraft>): void {
    this.edit(id, changes);
  }

  /** Part 21: the line's stations by code with their operations, to build a route from. */
  stations(lineId: EntityId): Promise<LineStation[]> {
    return (this.repository as LineRepository).stations(lineId);
  }

  /** The server refuses a line that still has stations; its message is shown and the list is read again. */
  remove(id: EntityId): Promise<boolean> {
    return this.drop((l) => l.id === id);
  }
}

@Injectable({ providedIn: 'root' })
export class WorkstationStore extends RemoteEntityStore<Workstation, WorkstationDraft> {
  protected readonly repository = inject(WorkstationRepository);
  protected override readonly feedsReports = true;

  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code)));

  operationCounts(): Promise<ReadonlyMap<EntityId, number>> {
    return (this.repository as WorkstationRepository).operationCounts();
  }

  create(data: WorkstationDraft): Promise<Workstation> {
    return this.add(data);
  }

  /** Name, code, department and line. The price has its own history (addRate). */
  update(id: EntityId, changes: Partial<Pick<WorkstationDraft, 'code' | 'name' | 'departmentId' | 'lineId'>>): void {
    this.edit(id, changes);
  }

  /** Reads the station with its price history. */
  async loadRates(id: EntityId): Promise<void> {
    await this.settled();
    this.adopt(this.normalize(await this.repository.get(id)));
  }

  /** Spec 12, L3: a new price from a date. The server refuses a date that has one; its message is shown. */
  addRate(id: EntityId, rate: number, effectiveFrom: IsoDate): void {
    this.command(id, null, (latest) => (this.repository as WorkstationRepository).addRate(latest, rate, effectiveFrom));
  }

  /** Spec 12, L3: removes a price that has not come into force yet. */
  removeRate(id: EntityId, rateId: EntityId): void {
    this.command(id, null, (latest) => (this.repository as WorkstationRepository).removeRate(latest, rateId));
  }

  /** The server refuses a workstation that operations still use: its message is shown and the list is read again. */
  remove(id: EntityId): Promise<boolean> {
    return this.drop((w) => w.id === id);
  }
}

@Injectable({ providedIn: 'root' })
export class RoutingStore extends RemoteEntityStore<RoutingOperation, OperationDraft> {
  protected override readonly repository = inject(OperationRepository);
  protected override readonly feedsReports = true;
  protected override readonly customFieldEntity = 'operation' as const;

  protected override normalize(op: RoutingOperation): RoutingOperation {
    return {
      ...op,
      departmentId: op.departmentId ?? null,
      companyHourlyRate: op.companyHourlyRate ?? 0,
      costMode: op.costMode ?? 'hourly',
      lumpUnitCost: op.lumpUnitCost ?? 0,
      machineHourlyRate: op.machineHourlyRate ?? 0,
      workerHourlyRate: op.workerHourlyRate ?? 0,
      groupId: op.groupId ?? null,
    };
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

  /** The groups of the routes that were read (spec 12). */
  private readonly groups = signal<readonly OperationGroup[]>([]);

  groupsOf(nodeId: EntityId): readonly OperationGroup[] {
    return this.groups().filter((g) => g.nodeId === nodeId);
  }

  /** Puts consecutive operations at one party under one price (L10, L11). The server's refusal is thrown to the caller. */
  async groupOperations(nodeId: EntityId, operationIds: readonly EntityId[], unitCost: number): Promise<void> {
    await this.settled();
    await this.repository.createGroup(nodeId, operationIds, unitCost);
    await this.reloadNode(nodeId); // the members changed too
  }

  async setGroupCost(group: OperationGroup, unitCost: number): Promise<void> {
    await this.settled();
    await this.repository.updateGroup(group, unitCost);
    await this.reloadNode(group.nodeId);
  }

  /** Takes the group apart: each operation is priced alone again. */
  async dissolveGroup(group: OperationGroup): Promise<void> {
    await this.settled();
    await this.repository.deleteGroup(group);
    await this.reloadNode(group.nodeId);
  }

  /** Part 21: adds the picked stations' ticked operations at the end of the route, then reads the route again. Returns how many were added. */
  async addFromLine(nodeId: EntityId, lineId: EntityId, picks: readonly LineStationPick[]): Promise<number> {
    await this.settled();
    const added = await this.repository.addFromLine(nodeId, lineId, picks);
    await this.reloadNode(nodeId);
    return added.length;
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
    this.groups.set([]);
    super.reset();
  }

  /** Reads one component's route (also after a quality rejection, which reopens other operations on the server). */
  async reloadNode(nodeId: EntityId): Promise<void> {
    await this.settled();
    const route = await this.repository.route(nodeId);
    this.openedNodes.add(nodeId);
    this.groups.update((groups) => [...groups.filter((g) => g.nodeId !== nodeId), ...route.groups]);
    this.state.update((items) => [...items.filter((op) => op.nodeId !== nodeId), ...route.operations.map((op) => this.normalize(op))]);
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
