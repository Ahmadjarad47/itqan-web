import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject } from '@angular/core';
import { Entity } from '@domain/models';
import { RemoteRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-error';

export interface PagedDto<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly hasNextPage: boolean;
}

/** `If-Match` value for a version the server sent (its ETag is the version in quotes). */
export function ifMatch(version: number | undefined): HttpHeaders {
  return new HttpHeaders({ 'If-Match': `"${version ?? 0}"` });
}

/**
 * Base of the REST adapters: one resource path, the server's DTOs mapped to the front end's models.
 * Lists may be plain arrays or paged; paged lists are read to the end.
 */
export abstract class HttpRepository<T extends Entity, TDto, TDraft = Omit<T, 'id' | 'version'>> extends RemoteRepository<T, TDraft> {
  protected readonly http = inject(HttpClient);

  /** Collection path under the API base, e.g. `/departments`. */
  protected abstract readonly path: string;

  protected abstract fromDto(dto: TDto): T;
  protected abstract toCreate(draft: TDraft): unknown;
  protected abstract toUpdate(entity: T): unknown;

  protected url(suffix = ''): string {
    return `${API_BASE}${this.path}${suffix}`;
  }

  /** True when the list call returns summaries; every record is then read in full (needed for fields the summary lacks). */
  protected readonly listIsSummary: boolean = false;

  /** Query string of the list call (filters the whole list needs). */
  protected listQuery(): string {
    return '';
  }

  async getAll(): Promise<T[]> {
    const first = await this.page(1);
    let items: TDto[];
    if (Array.isArray(first)) {
      items = first;
    } else {
      items = [...first.items];
      let page = first;
      while (page.hasNextPage) {
        page = (await this.page(page.page + 1)) as PagedDto<TDto>;
        items.push(...page.items);
      }
    }
    const mapped = items.map((dto) => this.fromDto(dto));
    return this.listIsSummary ? Promise.all(mapped.map((entity) => this.get(entity.id))) : mapped;
  }

  /** The version to send as If-Match: the one the record carries, or the server's current one when a summary list did not include it. */
  protected async versionOf(entity: T): Promise<number | undefined> {
    return entity.version ?? (await this.get(entity.id)).version;
  }

  async create(draft: TDraft): Promise<T> {
    return this.fromDto(await firstValueFrom(this.http.post<TDto>(this.url(), this.toCreate(draft))));
  }

  async update(entity: T): Promise<T> {
    return this.fromDto(await firstValueFrom(this.http.put<TDto>(this.url(`/${entity.id}`), this.toUpdate(entity), { headers: ifMatch(await this.versionOf(entity)) })));
  }

  async delete(entity: T): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url(`/${entity.id}`), { headers: ifMatch(await this.versionOf(entity)) }));
  }

  /** Reads one record by id. */
  async get(id: string): Promise<T> {
    return this.fromDto(await firstValueFrom(this.http.get<TDto>(this.url(`/${id}`))));
  }

  private async page(page: number): Promise<TDto[] | PagedDto<TDto>> {
    const query = this.listQuery();
    const separator = query ? '&' : '';
    const response = await firstValueFrom(this.http.get<TDto[] | PagedDto<TDto> | { page: PagedDto<TDto> }>(this.url(`?${query}${separator}page=${page}&pageSize=200`)));
    // Some lists carry counters next to the page: { counts, page: { items, ... } }.
    return !Array.isArray(response) && 'page' in response && typeof response.page === 'object' ? response.page : (response as TDto[] | PagedDto<TDto>);
  }
}
