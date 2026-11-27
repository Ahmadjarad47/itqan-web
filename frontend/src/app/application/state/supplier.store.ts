import { computed, inject, Injectable } from '@angular/core';
import { EntityId, Supplier } from '@domain/models';
import { SupplierRepository } from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

@Injectable({ providedIn: 'root' })
export class SupplierStore extends RemoteEntityStore<Supplier> {
  protected readonly repository = inject(SupplierRepository);
  protected override readonly customFieldEntity = 'supplier' as const;

  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.name.localeCompare(b.name, 'ar')));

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
}
