import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EntityId, Folder, FolderSummary } from '@domain/models';
import { FolderGateway } from '@domain/ports/folder.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { ifMatch } from '../http-repository';

interface FolderDto {
  id: string;
  parentId?: string | null;
  name: string;
  folderCount: number;
  fileCount: number;
  version: number;
}

const fromDto = (dto: FolderDto): Folder => ({ id: dto.id, parentId: dto.parentId ?? null, name: dto.name, folderCount: dto.folderCount ?? 0, fileCount: dto.fileCount ?? 0, version: dto.version });

@Injectable({ providedIn: 'root' })
export class HttpFolderGateway extends FolderGateway {
  private readonly http = inject(HttpClient);

  async list(ownerId: EntityId): Promise<Folder[]> {
    return (await firstValueFrom(this.http.get<FolderDto[]>(`${API_BASE}/folders?ownerType=bom-node&ownerId=${ownerId}`))).map(fromDto);
  }

  /** The server takes at most 200 ids per call. */
  async summary(ownerIds: readonly EntityId[]): Promise<FolderSummary[]> {
    const ids = [...new Set(ownerIds)];
    const out: FolderSummary[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200).join(',');
      out.push(...(await firstValueFrom(this.http.get<FolderSummary[]>(`${API_BASE}/folders/summary?ownerIds=${chunk}`))));
    }
    return out;
  }

  async create(ownerId: EntityId, parentId: EntityId | null, name: string): Promise<Folder> {
    const dto = await firstValueFrom(this.http.post<FolderDto>(`${API_BASE}/folders`, { ownerType: 'bom-node', ownerId, ...(parentId ? { parentId } : {}), name }));
    return fromDto(dto);
  }

  async rename(folder: Folder, name: string): Promise<Folder> {
    return fromDto(await firstValueFrom(this.http.patch<FolderDto>(`${API_BASE}/folders/${folder.id}`, { name }, { headers: ifMatch(folder.version) })));
  }

  async move(folder: Folder, parentId: EntityId | null): Promise<Folder> {
    return fromDto(await firstValueFrom(this.http.post<FolderDto>(`${API_BASE}/folders/${folder.id}/move`, parentId ? { parentId } : {}, { headers: ifMatch(folder.version) })));
  }

  async remove(folder: Folder): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${API_BASE}/folders/${folder.id}`, { headers: ifMatch(folder.version) }));
  }
}
