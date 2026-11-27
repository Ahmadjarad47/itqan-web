import { Injectable } from '@angular/core';
import { CatalogList, CatalogOption } from '@domain/models';
import { CatalogOptionDraft, CatalogOptionRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository } from '../http-repository';

interface CatalogOptionDto {
  id: string;
  list: CatalogList;
  name: string;
  code: string;
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpCatalogOptionRepository extends HttpRepository<CatalogOption, CatalogOptionDto, CatalogOptionDraft> implements CatalogOptionRepository {
  protected readonly path = '/catalog-options';

  protected fromDto(dto: CatalogOptionDto): CatalogOption {
    return { id: dto.id, list: dto.list, name: dto.name, code: dto.code, version: dto.version };
  }

  protected toCreate(draft: CatalogOptionDraft): unknown {
    return { list: draft.list, name: draft.name, code: draft.code };
  }

  protected toUpdate(entity: CatalogOption): unknown {
    return { name: entity.name, code: entity.code };
  }

  /** The two lists are read separately. */
  override async getAll(): Promise<CatalogOption[]> {
    const lists: CatalogList[] = ['category', 'nature'];
    const results = await Promise.all(lists.map((list) => firstValueFrom(this.http.get<CatalogOptionDto[]>(`${API_BASE}/catalog-options?list=${list}`))));
    return results.flat().map((dto) => this.fromDto(dto));
  }
}
