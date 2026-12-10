import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject } from '@angular/core';
import { DataCoverage } from '@core/data/data-coverage';
import { Entity } from '@domain/models';
import { RemoteRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-error';
import { MAX_PAGES, MAX_PAGES_FOR, readPages } from './load-limits';

export interface PagedDto<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly hasNextPage: boolean;
}

/** The version inside an ETag. The web server appends the encoding to a compressed response's ETag ("12-gzip"). */
export function versionFromETag(etag: string): number {
  return Number(etag.replace(/"/g, '').replace(/-(gzip|zstd|br)$/, ''));
}

/** `If-Match` value for a version the server sent (its ETag is the version in quotes). */
export function ifMatch(version: number | undefined): HttpHeaders {
  return new HttpHeaders({ 'If-Match': `"${version ?? 0}"` });
}

/**
 * Base of the REST adapters: one resource path, the server's DTOs mapped to the front end's models.
 * Lists may be plain arrays or paged; a long paged list is read up to a limit and recorded as partial.
 */
export abstract class HttpRepository<T extends Entity, TDto, TDraft = Omit<T, 'id' | 'version'>> extends RemoteRepository<T, TDraft> {
  protected readonly http = inject(HttpClient);
  protected readonly coverage = inject(DataCoverage);

  /** Collection path under the API base, e.g. `/departments`. */
  protected abstract readonly path: string;

  protected abstract fromDto(dto: TDto): T;
  protected abstract toCreate(draft: TDraft): unknown;
  protected abstract toUpdate(entity: T): unknown;

  protected url(suffix = ''): string {
    return `${API_BASE}${this.path}${suffix}`;
  }

  /** True when the list also has to carry each record in full (`?view=full`): the screens need fields the summary leaves out. */
  protected readonly fullList: boolean = false;

  /** Query string of the list call (filters the whole list needs). */
  protected listQuery(): string {
    return this.fullList ? 'view=full' : '';
  }

  async getAll(): Promise<T[]> {
    return this.readAll(this.listQuery(), this.path.slice(1));
  }

  /** Reads one list (all its pages up to the limit) under the given query string; `resource` names it in the coverage report. */
  protected async readAll(query: string, resource: string): Promise<T[]> {
    const first = await this.page(1, query);
    const items = Array.isArray(first)
      ? first
      : await readPages(this.coverage, resource, MAX_PAGES_FOR[this.path.slice(1)] ?? MAX_PAGES, async (n) => (n === 1 ? first : ((await this.page(n, query)) as PagedDto<TDto>)));
    return items.map((dto) => this.fromDto(dto));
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

  private async page(page: number, query: string): Promise<TDto[] | PagedDto<TDto>> {
    const separator = query ? '&' : '';
    const response = await firstValueFrom(this.http.get<TDto[] | PagedDto<TDto> | { page: PagedDto<TDto> }>(this.url(`?${query}${separator}page=${page}&pageSize=200`)));
    // Some lists carry counters next to the page: { counts, page: { items, ... } }.
    return !Array.isArray(response) && 'page' in response && typeof response.page === 'object' ? response.page : (response as TDto[] | PagedDto<TDto>);
  }
}
