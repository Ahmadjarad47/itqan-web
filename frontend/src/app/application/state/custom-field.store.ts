import { computed, effect, inject, Injectable } from '@angular/core';
import { CustomFieldDefinition, CustomFieldEntity, EntityId } from '@domain/models';
import { CustomFieldDraft, CustomFieldRepository } from '@domain/ports/repositories';
import { CustomFieldRegistry } from './custom-field-registry';
import { RemoteEntityStore } from './entity-store';

export type { CustomFieldDraft };

@Injectable({ providedIn: 'root' })
export class CustomFieldStore extends RemoteEntityStore<CustomFieldDefinition, CustomFieldDraft> {
  protected readonly repository = inject(CustomFieldRepository);
  private readonly registry = inject(CustomFieldRegistry);

  private readonly byEntity = computed(() => {
    const map = new Map<CustomFieldEntity, CustomFieldDefinition[]>();
    for (const field of this.all()) {
      const list = map.get(field.entity) ?? [];
      list.push(field);
      map.set(field.entity, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.order - b.order);
    return map;
  });

  constructor() {
    super();
    effect(() => {
      const active = new Map<CustomFieldEntity, ReadonlySet<string>>();
      for (const [entity, list] of this.byEntity()) active.set(entity, new Set(list.filter((f) => f.active).map((f) => f.id)));
      this.registry.activeIds.set(active);
    });
  }

  /** Every definition of an entity, active or not (admin view). */
  forEntity(entity: CustomFieldEntity): readonly CustomFieldDefinition[] {
    return this.byEntity().get(entity) ?? [];
  }

  /** Active definitions rendered on forms. */
  activeFor(entity: CustomFieldEntity): readonly CustomFieldDefinition[] {
    return this.forEntity(entity).filter((f) => f.active);
  }

  listColumns(entity: CustomFieldEntity): readonly CustomFieldDefinition[] {
    return this.activeFor(entity).filter((f) => f.showInList);
  }

  /** A new definition goes last in its entity; the type and the entity never change afterwards. */
  create(draft: CustomFieldDraft): Promise<CustomFieldDefinition> {
    return this.add(draft);
  }

  update(id: EntityId, changes: Partial<Omit<CustomFieldDraft, 'entity' | 'type'>>): void {
    this.edit(id, changes);
  }

  /** Swaps the position of a field with its neighbour. */
  move(id: EntityId, direction: -1 | 1): void {
    const field = this.find(id);
    if (!field) return;
    const list = this.forEntity(field.entity);
    const index = list.findIndex((f) => f.id === id);
    const neighbour = list[index + direction];
    if (!neighbour) return;
    const ids = list.map((f) => f.id);
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    // Show the new order at once, then tell the server.
    this.replaceLocal(id, { ...field, order: neighbour.order });
    this.replaceLocal(neighbour.id, { ...neighbour, order: field.order });
    void this.repository.reorder(field.entity, ids).then(() => this.load()).catch((error) => this.recover(error));
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((f) => f.id === id);
  }
}
