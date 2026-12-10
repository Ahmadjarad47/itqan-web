import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Attachment, AttachmentKind, EntityId, IsoDateTime, OfficeSession, PreviewStatus } from '@domain/models';
import { AttachmentGateway, AttachmentOwner } from '@domain/ports/attachment.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE, ApiError } from '../api-error';
import { ifMatch } from '../http-repository';

interface AttachmentDto {
  id: string;
  fileName: string;
  size: number;
  kind: AttachmentKind;
  uploadedAt: IsoDateTime;
  subKey?: string | null;
  subId?: string | null;
  version: number;
  folderId?: string | null;
  previewStatus?: PreviewStatus;
  uploadedByName?: string | null;
}

const toKebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const toCamel = (key: string) => key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

@Injectable({ providedIn: 'root' })
export class HttpAttachmentGateway extends AttachmentGateway {
  private readonly http = inject(HttpClient);

  async list(owner: AttachmentOwner): Promise<Attachment[]> {
    const query = new URLSearchParams({ ownerType: owner.type, ownerId: owner.id, ...(owner.subKey ? { subKey: toKebab(owner.subKey) } : {}), ...(owner.subId ? { subId: owner.subId } : {}) }).toString();
    const items = await firstValueFrom(this.http.get<AttachmentDto[]>(`${API_BASE}/files?${query}`));
    return items.map((dto) => this.map(dto));
  }

  async listFolder(owner: AttachmentOwner, folderId: EntityId | null): Promise<Attachment[]> {
    const query = new URLSearchParams({ ownerType: owner.type, ownerId: owner.id, ...(folderId ? { folderId } : {}) }).toString();
    const items = await firstValueFrom(this.http.get<AttachmentDto[]>(`${API_BASE}/files?${query}`));
    return items.map((dto) => this.map(dto));
  }

  async get(id: EntityId): Promise<Attachment> {
    return this.map(await firstValueFrom(this.http.get<AttachmentDto>(`${API_BASE}/files/${id}`)));
  }

  async move(attachment: Attachment, folderId: EntityId | null): Promise<Attachment> {
    const dto = await firstValueFrom(this.http.post<AttachmentDto>(`${API_BASE}/files/${attachment.id}/move`, folderId ? { folderId } : {}, { headers: ifMatch(attachment.version) }));
    return this.map(dto);
  }

  preview(id: EntityId): Promise<Blob> {
    return firstValueFrom(this.http.get(`${API_BASE}/files/${id}/preview`, { responseType: 'blob' }));
  }

  async officeSession(id: EntityId): Promise<OfficeSession | null> {
    try {
      const dto = await firstValueFrom(this.http.post<{ documentServerUrl: string; config: unknown }>(`${API_BASE}/files/${id}/office/session`, {}));
      return { documentServerUrl: dto.documentServerUrl, config: dto.config };
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : cause instanceof HttpErrorResponse ? cause.status : 0;
      if (status === 404) return null;
      throw cause;
    }
  }

  async upload(owner: AttachmentOwner, file: File, kind?: AttachmentKind | null, folderId?: EntityId | null): Promise<Attachment> {
    const form = new FormData();
    form.append('ownerType', owner.type);
    form.append('ownerId', owner.id);
    if (owner.subKey) form.append('subKey', toKebab(owner.subKey));
    if (owner.subId) form.append('subId', owner.subId);
    if (kind) form.append('kind', kind);
    if (folderId) form.append('folderId', folderId);
    form.append('file', file, file.name);
    return this.map(await firstValueFrom(this.http.post<AttachmentDto>(`${API_BASE}/files`, form)));
  }

  async remove(attachment: Attachment): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${API_BASE}/files/${attachment.id}`, { headers: ifMatch(attachment.version) }));
  }

  download(id: EntityId): Promise<Blob> {
    return firstValueFrom(this.http.get(`${API_BASE}/files/${id}/content`, { responseType: 'blob' }));
  }

  private map(dto: AttachmentDto): Attachment {
    return { id: dto.id, name: dto.fileName, size: dto.size, kind: dto.kind, uploadedAt: dto.uploadedAt, version: dto.version, stage: dto.subKey ? toCamel(dto.subKey) : undefined, subId: dto.subId ?? undefined, folderId: dto.folderId ?? undefined, previewStatus: dto.previewStatus, uploadedByName: dto.uploadedByName ?? undefined };
  }
}
