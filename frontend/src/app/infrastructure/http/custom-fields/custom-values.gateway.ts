import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CustomFieldEntity, CustomFieldValue, EntityId } from '@domain/models';
import { CustomValuesGateway, CustomValuesSaved } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { ifMatch, versionFromETag } from '../http-repository';

const toKebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Saves the values a record carries: one call per record, with the record's own version. */
@Injectable({ providedIn: 'root' })
export class HttpCustomValuesGateway extends CustomValuesGateway {
  private readonly http = inject(HttpClient);

  async save(entity: CustomFieldEntity, id: EntityId, version: number, values: Readonly<Record<string, CustomFieldValue>>): Promise<CustomValuesSaved> {
    const response = await firstValueFrom(
      this.http.put<{ values: Record<string, CustomFieldValue>; missing: string[] }>(`${API_BASE}/custom-fields/values/${toKebab(entity)}/${id}`, { values }, { headers: ifMatch(version), observe: 'response' }),
    );
    const etag = response.headers.get('ETag') ?? '';
    return { values: response.body?.values ?? {}, missing: response.body?.missing ?? [], version: versionFromETag(etag) };
  }
}
