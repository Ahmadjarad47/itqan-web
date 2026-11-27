import { Injectable } from '@angular/core';
import { EntityId, Shelf, Warehouse } from '@domain/models';
import { WarehouseDraft, WarehouseRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch } from '../http-repository';

interface WarehouseDto {
  id: string;
  code: string;
  name: string;
  address: string;
  phones: string;
  managerId: string | null;
  parentId: string | null;
  shelves: Shelf[];
  createdAt?: string;
  version: number;
}

@Injectable({ providedIn: 'root' })
export class HttpWarehouseRepository extends HttpRepository<Warehouse, WarehouseDto, WarehouseDraft> implements WarehouseRepository {
  protected readonly path = '/warehouses';
  // The list leaves out the shelves and the version: every warehouse is read in full.
  protected override readonly listIsSummary = true;

  protected fromDto(dto: WarehouseDto): Warehouse {
    return {
      id: dto.id,
      code: dto.code,
      name: dto.name,
      address: dto.address ?? '',
      managerId: dto.managerId,
      phones: dto.phones ?? '',
      parentId: dto.parentId,
      shelves: (dto.shelves ?? []).map((s) => ({ id: s.id, code: s.code, name: s.name })),
      createdAt: (dto.createdAt ?? '').slice(0, 10),
      version: dto.version,
    };
  }

  protected toCreate(draft: WarehouseDraft): unknown {
    return { code: draft.code, name: draft.name, address: draft.address, phones: draft.phones, managerId: draft.managerId, parentId: draft.parentId };
  }

  protected toUpdate(w: Warehouse): unknown {
    return { code: w.code, name: w.name, address: w.address, phones: w.phones, managerId: w.managerId, parentId: w.parentId };
  }

  async addShelf(w: Warehouse, shelf: Omit<Shelf, 'id'>): Promise<Warehouse> {
    return this.fromDto(await firstValueFrom(this.http.post<WarehouseDto>(this.url(`/${w.id}/shelves`), { code: shelf.code, name: shelf.name }, { headers: ifMatch(await this.versionOf(w)) })));
  }

  async addShelfRange(w: Warehouse, prefix: string, count: number): Promise<Warehouse> {
    return this.fromDto(await firstValueFrom(this.http.post<WarehouseDto>(this.url(`/${w.id}/shelves`), { prefix, count }, { headers: ifMatch(await this.versionOf(w)) })));
  }

  async updateShelf(w: Warehouse, shelfId: EntityId, changes: Omit<Shelf, 'id'>): Promise<Warehouse> {
    return this.fromDto(await firstValueFrom(this.http.put<WarehouseDto>(this.url(`/${w.id}/shelves/${shelfId}`), { code: changes.code, name: changes.name }, { headers: ifMatch(await this.versionOf(w)) })));
  }

  async removeShelf(w: Warehouse, shelfId: EntityId): Promise<Warehouse> {
    return this.fromDto(await firstValueFrom(this.http.delete<WarehouseDto>(this.url(`/${w.id}/shelves/${shelfId}`), { headers: ifMatch(await this.versionOf(w)) })));
  }
}
