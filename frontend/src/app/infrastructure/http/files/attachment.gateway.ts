import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Attachment, AttachmentKind, EntityId, IsoDateTime } from '@domain/models';
import { AttachmentGateway, AttachmentOwner } from '@domain/ports/attachment.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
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

  async upload(owner: AttachmentOwner, file: File, kind: AttachmentKind): Promise<Attachment> {
    const form = new FormData();
    form.append('ownerType', owner.type);
    form.append('ownerId', owner.id);
    if (owner.subKey) form.append('subKey', toKebab(owner.subKey));
    if (owner.subId) form.append('subId', owner.subId);
    form.append('kind', kind);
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
    return { id: dto.id, name: dto.fileName, size: dto.size, kind: dto.kind, uploadedAt: dto.uploadedAt, version: dto.version, stage: dto.subKey ? toCamel(dto.subKey) : undefined, subId: dto.subId ?? undefined };
  }
}
