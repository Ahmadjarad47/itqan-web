import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { AttachmentKind, FileTypeRule } from '@domain/models';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { ifMatch } from '../http-repository';

interface FileTypeDto {
  kind: AttachmentKind;
  label: string;
  extensions: string[];
  version: number;
}

const fromDto = (dto: FileTypeDto): FileTypeRule => ({ kind: dto.kind, label: dto.label, extensions: dto.extensions ?? [], version: dto.version });

@Injectable({ providedIn: 'root' })
export class HttpFileTypeGateway extends FileTypeGateway {
  private readonly http = inject(HttpClient);

  async list(): Promise<FileTypeRule[]> {
    return (await firstValueFrom(this.http.get<FileTypeDto[]>(`${API_BASE}/files/types`))).map(fromDto);
  }

  async save(kind: AttachmentKind, extensions: readonly string[], version: number): Promise<FileTypeRule> {
    return fromDto(await firstValueFrom(this.http.put<FileTypeDto>(`${API_BASE}/files/types/${kind}`, { extensions }, { headers: ifMatch(version) })));
  }
}
