import { inject, Injectable, signal } from '@angular/core';
import { EntityId, Supplier } from '@domain/models';
import { SupplierRepository } from '@domain/ports/repositories';
import { SupplierFilter, SupplierListPage } from '@domain/ports/supplier-list';
import { RemoteEntityStore } from './entity-store';

/** Suppliers are never read whole: screens search and page them on the server, and read the ones they name by id. */
@Injectable({ providedIn: 'root' })
export class SupplierStore extends RemoteEntityStore<Supplier> {
  protected readonly repository = inject(SupplierRepository);
  protected override readonly customFieldEntity = 'supplier' as const;
  private readonly reading = new Map<EntityId, Promise<void>>();

  /** Goes up after every change, here or by someone else: the list and the pickers read their page again. */
  readonly revision = signal(0);

  /** Nothing is read at start-up. A later load (a reconnect) reads the suppliers already held again. */
  override async load(): Promise<void> {
    const held = this.all().map((supplier) => supplier.id);
    if (held.length) this.state.set((await this.suppliers.byIds(held)).map((supplier) => this.normalize(supplier)));
  }

  /** One page from the server; its suppliers are remembered, so they can be named and edited. */
  async search(filter: SupplierFilter, page: number, pageSize: number): Promise<SupplierListPage> {
    const result = await this.suppliers.list(filter, page, pageSize);
    this.remember(result.items);
    return result;
  }

  /** Reads those of `ids` not held yet, so `find` can name them. Resolves once every one of them has been answered. */
  async ensureMany(ids: readonly (EntityId | null | undefined)[]): Promise<void> {
    const wanted = [...new Set(ids.filter((id): id is EntityId => !!id))].filter((id) => !this.find(id));
    const fresh = wanted.filter((id) => !this.reading.has(id));
    if (fresh.length) {
      const read = this.suppliers
        .byIds(fresh)
        .then(
          (found) => {
            if (found.length) this.remember(found);
          },
          () => undefined, // the screen shows a dash; the next screen asks again
        )
        .finally(() => fresh.forEach((id) => this.reading.delete(id)));
      fresh.forEach((id) => this.reading.set(id, read));
    }
    await Promise.all(wanted.map((id) => this.reading.get(id)));
  }

  create(data: Omit<Supplier, 'id' | 'version'>): Promise<Supplier> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<Omit<Supplier, 'id' | 'version'>>): void {
    this.edit(id, changes);
  }

  /** False when the server refuses (for example the supplier is used by a purchase request). */
  remove(id: EntityId): Promise<boolean> {
    return this.drop((supplier) => supplier.id === id);
  }

  override async syncOne(id: EntityId, action: 'created' | 'updated' | 'deleted'): Promise<void> {
    await super.syncOne(id, action);
    this.revision.update((n) => n + 1);
  }

  protected override reportsChanged(): void {
    this.revision.update((n) => n + 1);
    super.reportsChanged();
  }

  private get suppliers(): SupplierRepository {
    return this.repository as SupplierRepository;
  }
}
