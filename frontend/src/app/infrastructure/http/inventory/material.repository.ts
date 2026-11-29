import { Injectable } from '@angular/core';
import { CostMethod, CustomFieldValue, EntityId, IsoDate, Material, MaterialKind, StockLocation, Unit } from '@domain/models';
import { MaterialFilter, MaterialSummary, MaterialDraft, MaterialRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { PagedDto, HttpRepository, ifMatch } from '../http-repository';

interface MaterialDto {
  id: string;
  code: string;
  name: string;
  kind: MaterialKind;
  unit: Unit;
  minStock: number;
  maxStock: number;
  categoryId: string | null;
  natureId: string | null;
  costMethod: CostMethod;
  marginType?: 'amount' | 'percent';
  marginValue?: number;
  notes?: string;
  unitCost: number;
  stock: number;
  locations?: { warehouseId: string; shelfId: string | null; quantity: number }[];
  createdAt?: string;
  version?: number;
  customFields?: Record<string, CustomFieldValue> | null;
}

@Injectable({ providedIn: 'root' })
export class HttpMaterialRepository extends HttpRepository<Material, MaterialDto, MaterialDraft> implements MaterialRepository {
  protected readonly path = '/materials';
  // The list carries every record in full (one call, `?view=full`).
  protected override readonly fullList = true;

  async list(filter: MaterialFilter, page: number, pageSize: number) {
    const params = new URLSearchParams({ view: 'full', page: String(page), pageSize: String(pageSize), sort: filter.sort });
    for (const key of ['q', 'categoryId', 'natureId', 'warehouseId', 'level'] as const) {
      const value = filter[key].trim();
      if (value) params.set(key, value);
    }
    const result = await firstValueFrom(this.http.get<PagedDto<MaterialDto>>(this.url(`?${params}`)));
    return { items: result.items.map((dto) => this.fromDto(dto)), page: result.page, pageSize: result.pageSize, total: result.total };
  }

  async summary(): Promise<MaterialSummary> {
    const dto = await firstValueFrom(this.http.get<Omit<MaterialSummary, 'optionUsage'> & { optionUsage: { optionId: string; cards: number }[] }>(this.url('/summary')));
    return { ...dto, optionUsage: new Map(dto.optionUsage.map((u) => [u.optionId, u.cards])) };
  }

  async byCode(code: string): Promise<Material | undefined> {
    const params = new URLSearchParams({ view: 'full', code: code.trim(), pageSize: '1' });
    const result = await firstValueFrom(this.http.get<PagedDto<MaterialDto>>(this.url(`?${params}`)));
    return result.items.length ? this.fromDto(result.items[0]) : undefined;
  }

  async suggestedCode(categoryId: EntityId | null, natureId: EntityId | null): Promise<string> {
    const params = new URLSearchParams({ ...(categoryId ? { categoryId } : {}), ...(natureId ? { natureId } : {}) });
    return (await firstValueFrom(this.http.get<{ code: string }>(this.url(`/suggested-code?${params}`)))).code;
  }

  protected fromDto(dto: MaterialDto): Material {
    return {
      id: dto.id,
      code: dto.code,
      name: dto.name,
      kind: dto.kind,
      unit: dto.unit,
      unitCost: dto.unitCost,
      stock: dto.stock,
      minStock: dto.minStock,
      maxStock: dto.maxStock ?? 0,
      categoryId: dto.categoryId,
      natureId: dto.natureId,
      costMethod: dto.costMethod,
      margin: { type: dto.marginType ?? 'percent', value: dto.marginValue ?? 0 },
      locations: (dto.locations ?? []).map((l): StockLocation => ({ warehouseId: l.warehouseId, shelfId: l.shelfId, quantity: l.quantity })),
      specFiles: [],
      notes: dto.notes ?? '',
      customFields: dto.customFields ?? {},
      createdAt: (dto.createdAt ?? '').slice(0, 10) as IsoDate,
      version: dto.version,
    };
  }

  protected toCreate(draft: MaterialDraft): unknown {
    return {
      code: draft.code || null,
      name: draft.name,
      kind: draft.kind,
      unit: draft.unit,
      minStock: draft.minStock,
      maxStock: draft.maxStock,
      categoryId: draft.categoryId,
      natureId: draft.natureId,
      costMethod: draft.costMethod,
      marginType: draft.margin.type,
      marginValue: draft.margin.value,
      notes: draft.notes,
      unitCost: draft.unitCost ?? 0,
      opening: (draft.opening ?? []).filter((o) => o.quantity > 0).map((o) => ({ warehouseId: o.warehouseId, shelfId: o.shelfId, quantity: o.quantity, unitCost: o.unitCost, expiryDate: o.expiryDate ?? null })),
      storage: (draft.storage ?? []).map((s) => ({ warehouseId: s.warehouseId, shelfId: s.shelfId })),
    };
  }

  protected toUpdate(m: Material): unknown {
    return {
      code: m.code,
      name: m.name,
      kind: m.kind,
      unit: m.unit,
      minStock: m.minStock,
      maxStock: m.maxStock,
      categoryId: m.categoryId,
      natureId: m.natureId,
      costMethod: m.costMethod,
      marginType: m.margin.type,
      marginValue: m.margin.value,
      notes: m.notes,
    };
  }

  async addLocation(m: Material, warehouseId: EntityId, shelfId: EntityId | null): Promise<Material> {
    return this.fromDto(await firstValueFrom(this.http.post<MaterialDto>(this.url(`/${m.id}/locations`), { warehouseId, shelfId }, { headers: ifMatch(await this.versionOf(m)) })));
  }

  async removeLocation(m: Material, warehouseId: EntityId, shelfId: EntityId | null): Promise<Material> {
    const query = new URLSearchParams({ warehouseId, ...(shelfId ? { shelfId } : {}) }).toString();
    return this.fromDto(await firstValueFrom(this.http.delete<MaterialDto>(this.url(`/${m.id}/locations?${query}`), { headers: ifMatch(await this.versionOf(m)) })));
  }
}
