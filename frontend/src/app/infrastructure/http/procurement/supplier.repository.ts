import { Injectable } from '@angular/core';
import { CustomFieldValue, EntityId, Supplier } from '@domain/models';
import { SupplierRepository } from '@domain/ports/repositories';
import { SupplierFilter, SupplierListPage } from '@domain/ports/supplier-list';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, PagedDto } from '../http-repository';

/** The server reads at most this many ids in one call. */
const IDS_PER_CALL = 200;

interface SupplierDto {
  id: string;
  name: string;
  category: string;
  rating: number;
  contactPerson: string;
  phone: string;
  email: string;
  city: string;
  customFields?: Record<string, CustomFieldValue> | null;
  version?: number;
  /** Only on list rows. */
  awardedCount?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpSupplierRepository extends HttpRepository<Supplier, SupplierDto> implements SupplierRepository {
  protected readonly path = '/suppliers';

  async list(filter: SupplierFilter, page: number, pageSize: number): Promise<SupplierListPage> {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (filter.q.trim()) params.set('q', filter.q.trim());
    if (filter.category) params.set('category', filter.category);
    const result = await this.read(params);
    return {
      items: result.items.map((dto) => this.fromDto(dto)),
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      awarded: new Map(result.items.map((dto) => [dto.id, dto.awardedCount ?? 0])),
    };
  }

  async byIds(ids: readonly EntityId[]): Promise<Supplier[]> {
    const calls: Promise<PagedDto<SupplierDto>>[] = [];
    for (let at = 0; at < ids.length; at += IDS_PER_CALL) {
      const params = new URLSearchParams({ pageSize: String(IDS_PER_CALL) });
      for (const id of ids.slice(at, at + IDS_PER_CALL)) params.append('ids', id);
      calls.push(this.read(params));
    }
    return (await Promise.all(calls)).flatMap((result) => result.items.map((dto) => this.fromDto(dto)));
  }

  private read(params: URLSearchParams): Promise<PagedDto<SupplierDto>> {
    return firstValueFrom(this.http.get<PagedDto<SupplierDto>>(this.url(`?${params}`)));
  }

  protected fromDto(dto: SupplierDto): Supplier {
    return {
      id: dto.id,
      name: dto.name,
      category: dto.category,
      rating: dto.rating,
      contactPerson: dto.contactPerson ?? '',
      phone: dto.phone ?? '',
      email: dto.email ?? '',
      city: dto.city ?? '',
      customFields: dto.customFields ?? {},
      version: dto.version,
    };
  }

  protected toCreate(draft: Omit<Supplier, 'id' | 'version'>): unknown {
    return { name: draft.name, category: draft.category, rating: draft.rating, contactPerson: draft.contactPerson, phone: draft.phone, email: draft.email, city: draft.city };
  }

  protected toUpdate(s: Supplier): unknown {
    return this.toCreate(s);
  }
}
