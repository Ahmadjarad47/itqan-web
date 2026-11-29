import { RequisitionFilter, RequisitionPage } from '@domain/ports/requisition-board';
import { ShelfUsage, WarehouseStockFilter, WarehouseStockPage } from '@domain/ports/warehouse-stock';
import { computed, inject, Injectable, signal } from '@angular/core';
import { RequisitionCounts } from '@domain/ports/repositories';
import { CatalogList, CatalogOption, EntityId, IsoDate, Requisition, RequisitionLine, RequisitionStatus, Shelf, Warehouse } from '@domain/models';
import {
  CatalogOptionDraft,
  CatalogOptionRepository,
  RequisitionDraft,
  RequisitionIssueLine,
  RequisitionRepository,
  WarehouseDraft,
  WarehouseRepository,
} from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

export interface WarehouseTreeRow {
  readonly warehouse: Warehouse;
  readonly depth: number;
}

@Injectable({ providedIn: 'root' })
export class WarehouseStore extends RemoteEntityStore<Warehouse, WarehouseDraft> {
  protected readonly repository = inject(WarehouseRepository);

  /** What a warehouse holds is read from the server a page at a time. */
  stockPage(id: EntityId, filter: WarehouseStockFilter, page: number, pageSize: number): Promise<WarehouseStockPage> {
    return (this.repository as WarehouseRepository).stock(id, filter, page, pageSize);
  }

  shelfUsage(id: EntityId): Promise<ShelfUsage[]> {
    return (this.repository as WarehouseRepository).shelfUsage(id);
  }

  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code)));

  /** Depth-first hierarchy (main warehouses followed by their sub-warehouses). */
  readonly tree = computed<WarehouseTreeRow[]>(() => {
    const rows: WarehouseTreeRow[] = [];
    const ids = new Set(this.all().map((w) => w.id));
    const walk = (parentId: EntityId | null, depth: number) => {
      this.sorted()
        .filter((w) => (parentId === null ? !w.parentId || !ids.has(w.parentId) : w.parentId === parentId))
        .forEach((warehouse) => {
          rows.push({ warehouse, depth });
          walk(warehouse.id, depth + 1);
        });
    };
    walk(null, 0);
    return rows;
  });

  readonly shelvesById = computed(() => {
    const map = new Map<EntityId, Shelf>();
    this.all().forEach((w) => w.shelves.forEach((s) => map.set(s.id, s)));
    return map;
  });

  children(id: EntityId): Warehouse[] {
    return this.sorted().filter((w) => w.parentId === id);
  }

  /** The warehouse and all of its sub-warehouses. */
  subtreeIds(id: EntityId): Set<EntityId> {
    const ids = new Set<EntityId>([id]);
    let added = true;
    while (added) {
      added = false;
      for (const w of this.all()) {
        if (w.parentId && ids.has(w.parentId) && !ids.has(w.id)) {
          ids.add(w.id);
          added = true;
        }
      }
    }
    return ids;
  }

  /** Full path such as «المستودع الرئيسي / مستودع المعادن». */
  path(id: EntityId | null | undefined): string {
    const names: string[] = [];
    let current = this.find(id);
    const seen = new Set<EntityId>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.unshift(current.name);
      current = this.find(current.parentId);
    }
    return names.join(' / ');
  }

  locationLabel(warehouseId: EntityId | null | undefined, shelfId: EntityId | null | undefined): string {
    const warehouse = this.find(warehouseId);
    if (!warehouse) return '—';
    const shelf = warehouse.shelves.find((s) => s.id === shelfId);
    return shelf ? `${warehouse.name} · ${shelf.code}` : warehouse.name;
  }

  isCodeTaken(code: string, exceptId?: EntityId): boolean {
    const wanted = code.trim().toUpperCase();
    return this.all().some((w) => w.id !== exceptId && w.code.toUpperCase() === wanted);
  }

  create(data: WarehouseDraft): Promise<Warehouse> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<Omit<Warehouse, 'id' | 'shelves' | 'version'>>): void {
    // A warehouse can never become its own ancestor.
    if (changes.parentId && this.subtreeIds(id).has(changes.parentId)) return;
    this.edit(id, changes);
  }

  addShelf(id: EntityId, shelf: Omit<Shelf, 'id'>): void {
    this.command(id, null, (latest) => this.repository.addShelf(latest, shelf));
  }

  /** Creates `count` shelves coded `<prefix>-01`, `<prefix>-02`, ... after the existing ones. */
  addShelfRange(id: EntityId, prefix: string, count: number): void {
    this.command(id, null, (latest) => this.repository.addShelfRange(latest, prefix, count));
  }

  updateShelf(id: EntityId, shelfId: EntityId, changes: Partial<Omit<Shelf, 'id'>>): void {
    const current = this.find(id)?.shelves.find((s) => s.id === shelfId);
    if (!current) return;
    const next = { code: changes.code ?? current.code, name: changes.name ?? current.name };
    this.command(
      id,
      (w) => ({ ...w, shelves: w.shelves.map((s) => (s.id === shelfId ? { ...s, ...next } : s)) }),
      (latest) => this.repository.updateShelf(latest, shelfId, next),
    );
  }

  removeShelf(id: EntityId, shelfId: EntityId): void {
    this.command(
      id,
      (w) => ({ ...w, shelves: w.shelves.filter((s) => s.id !== shelfId) }),
      (latest) => this.repository.removeShelf(latest, shelfId),
    );
  }

  /** The sub-warehouses move up to the removed one's parent (the server does the same). */
  async remove(id: EntityId): Promise<boolean> {
    const parentId = this.find(id)?.parentId ?? null;
    const removed = await this.drop((w) => w.id === id);
    if (removed) {
      this.state.update((items) => items.map((w) => (w.parentId === id ? { ...w, parentId } : w)));
    }
    return removed;
  }
}

@Injectable({ providedIn: 'root' })
export class CatalogOptionStore extends RemoteEntityStore<CatalogOption, CatalogOptionDraft> {
  protected readonly repository = inject(CatalogOptionRepository);

  /** The server has no «one option» endpoint: a changed option is found in the list. */
  protected override async fetchOne(id: EntityId): Promise<CatalogOption> {
    const found = (await this.repository.getAll()).find((option) => option.id === id);
    if (!found) throw Object.assign(new Error('not found'), { status: 404 });
    return found;
  }

  readonly categories = computed(() => this.list('category'));
  readonly natures = computed(() => this.list('nature'));

  private list(list: CatalogList): CatalogOption[] {
    return this.all()
      .filter((o) => o.list === list)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }

  name(id: EntityId | null | undefined): string {
    return this.find(id)?.name ?? '—';
  }

  create(list: CatalogList, name: string, code: string): Promise<CatalogOption> {
    return this.add({ list, name: name.trim(), code: code.trim().toUpperCase() });
  }

  update(id: EntityId, changes: Partial<Pick<CatalogOption, 'name' | 'code'>>): void {
    this.edit(id, { ...changes, ...(changes.code ? { code: changes.code.toUpperCase() } : {}) });
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((o) => o.id === id);
  }
}

export type NewRequisition = Omit<Requisition, 'id' | 'number' | 'status' | 'deliveredAt' | 'lines' | 'version'> & {
  readonly lines: readonly Omit<RequisitionLine, 'id'>[];
};

@Injectable({ providedIn: 'root' })
export class RequisitionStore extends RemoteEntityStore<Requisition, RequisitionDraft> {
  /** Counted by the server over every requisition. */
  serverCounts(): Promise<RequisitionCounts> {
    return (this.repository as RequisitionRepository).counts();
  }

  protected readonly repository = inject(RequisitionRepository);

  /** Goes up after every change this screen saved: the board reads its page and counts again. */
  readonly revision = signal(0);

  /** Nothing is read at start-up: the board asks for the page it shows. */
  protected override fetchAll(): Promise<Requisition[]> {
    return Promise.resolve([]);
  }

  /** One page of the board from the server; its requisitions are remembered, so they can be edited and issued. */
  async search(filter: RequisitionFilter, page: number, pageSize: number): Promise<RequisitionPage> {
    const result = await (this.repository as RequisitionRepository).search(filter, page, pageSize);
    this.remember(result.items.map((row) => row.requisition));
    return result;
  }

  protected override reportsChanged(): void {
    this.revision.update((n) => n + 1);
    super.reportsChanged();
  }

  /** The server numbers system requisitions (MR-<year>-NNN); a paper requisition brings its own number. */
  create(data: NewRequisition, paperNumber?: string): Promise<Requisition> {
    return this.add({ ...data, number: data.origin === 'paper' ? paperNumber?.trim() : undefined });
  }

  /** `delivered` is reached only by issuing the requisition's lines. */
  setStatus(id: EntityId, status: RequisitionStatus): void {
    this.command(id, { status }, (latest) => this.repository.setStatus(latest, status));
  }

  update(id: EntityId, changes: Partial<Omit<Requisition, 'id' | 'number' | 'version'>>): void {
    this.edit(id, changes);
  }

  /** Issues the lines from the places chosen; the server posts the stock movements and closes the requisition. */
  async issue(id: EntityId, date: IsoDate, lines: readonly RequisitionIssueLine[]): Promise<boolean> {
    await this.settled();
    const current = this.find(id);
    if (!current) return false;
    try {
      this.replaceLocal(id, this.normalize(await this.repository.issue(current, date, lines)));
      this.reportsChanged();
      return true;
    } catch (error) {
      await this.recover(error, [id]);
      return false;
    }
  }
}
