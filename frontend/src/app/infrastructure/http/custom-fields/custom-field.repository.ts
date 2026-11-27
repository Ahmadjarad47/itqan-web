import { Injectable } from '@angular/core';
import { CustomFieldDefinition, CustomFieldEntity, CustomFieldType, EntityId } from '@domain/models';
import { CustomFieldDraft, CustomFieldRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository } from '../http-repository';

interface DefinitionDto {
  id: string;
  entity: string;
  label: string;
  type: CustomFieldType;
  required: boolean;
  options: string[];
  placeholder: string;
  unit: string;
  position: number;
  active: boolean;
  showInList: boolean;
  version?: number;
}

const toKebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const toCamel = (key: string) => key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

@Injectable({ providedIn: 'root' })
export class HttpCustomFieldRepository extends HttpRepository<CustomFieldDefinition, DefinitionDto, CustomFieldDraft> implements CustomFieldRepository {
  protected readonly path = '/custom-fields';

  protected fromDto(dto: DefinitionDto): CustomFieldDefinition {
    return {
      id: dto.id,
      entity: toCamel(dto.entity) as CustomFieldEntity,
      label: dto.label,
      type: dto.type,
      required: dto.required,
      options: dto.options ?? [],
      placeholder: dto.placeholder ?? '',
      unit: dto.unit ?? '',
      order: dto.position,
      active: dto.active,
      showInList: dto.showInList,
      version: dto.version,
    };
  }

  protected toCreate(draft: CustomFieldDraft): unknown {
    return {
      entity: toKebab(draft.entity),
      type: draft.type,
      label: draft.label,
      required: draft.required,
      options: draft.options,
      placeholder: draft.placeholder,
      unit: draft.unit,
      active: draft.active,
      showInList: draft.showInList,
    };
  }

  /** The entity and the type never change after creation. */
  protected toUpdate(d: CustomFieldDefinition): unknown {
    return { label: d.label, required: d.required, options: d.options, placeholder: d.placeholder, unit: d.unit, active: d.active, showInList: d.showInList };
  }

  async reorder(entity: CustomFieldEntity, ids: readonly EntityId[]): Promise<void> {
    await firstValueFrom(this.http.put<unknown>(this.url('/order'), { entity: toKebab(entity), ids }));
  }
}
