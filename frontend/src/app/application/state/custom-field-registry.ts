import { Injectable, signal } from '@angular/core';
import { CustomFieldEntity } from '@domain/models';

/** Ids of the active custom-field definitions per entity: the server accepts values for those only. */
@Injectable({ providedIn: 'root' })
export class CustomFieldRegistry {
  readonly activeIds = signal<ReadonlyMap<CustomFieldEntity, ReadonlySet<string>>>(new Map());

  isActive(entity: CustomFieldEntity, fieldId: string): boolean {
    return this.activeIds().get(entity)?.has(fieldId) ?? false;
  }
}
