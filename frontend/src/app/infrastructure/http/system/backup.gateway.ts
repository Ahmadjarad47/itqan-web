import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Backup, BackupDownloadLink, BackupList, MaintenanceOutcome, MaintenanceStatus } from '@domain/models';
import { BackupGateway } from '@domain/ports/backup.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';

interface BackupDto extends Partial<Omit<Backup, 'createdBy'>> {
  id: string;
  name: string;
  createdBy?: { id: string; name: string } | null;
}

interface BackupListDto {
  items?: BackupDto[];
  freeBytes?: number;
  busy?: { operation: string; backupId?: string | null; startedAt: string } | null;
}

interface MaintenanceDto {
  active?: boolean;
  operation?: string | null;
  startedAt?: string | null;
  outcome?: OutcomeDto | null;
}

const fromDto = (dto: BackupDto): Backup => ({
  id: dto.id,
  name: dto.name,
  kind: dto.kind ?? 'manual',
  status: dto.status ?? 'running',
  createdAt: dto.createdAt ?? '',
  finishedAt: dto.finishedAt ?? null,
  createdBy: dto.createdBy ?? null,
  databaseBytes: dto.databaseBytes ?? 0,
  fileCount: dto.fileCount ?? 0,
  fileBytes: dto.fileBytes ?? 0,
  totalBytes: dto.totalBytes ?? 0,
  error: dto.error ?? null,
});

interface OutcomeDto {
  status?: 'succeeded' | 'failed';
  safetyBackupId?: string | null;
  message?: string | null;
}

/** `outcome` of GET system/maintenance: `{ status: succeeded | failed, finishedAt, backupId, backupName, safetyBackupId, message }`. */
export function readOutcome(raw: OutcomeDto | null | undefined): MaintenanceOutcome | null {
  if (!raw) return null;
  return { success: raw.status === 'succeeded', message: raw.message ?? '', safetyBackupId: raw.safetyBackupId ?? null };
}

@Injectable({ providedIn: 'root' })
export class HttpBackupGateway extends BackupGateway {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_BASE}/system/backups`;

  async list(): Promise<BackupList> {
    const dto = await firstValueFrom(this.http.get<BackupListDto>(this.base));
    return {
      items: (dto.items ?? []).map(fromDto),
      freeBytes: dto.freeBytes ?? 0,
      busy: dto.busy ? { operation: dto.busy.operation, backupId: dto.busy.backupId ?? null, startedAt: dto.busy.startedAt } : null,
    };
  }

  async create(): Promise<Backup> {
    return fromDto(await firstValueFrom(this.http.post<BackupDto>(this.base, null)));
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/${id}`));
  }

  async downloadLink(id: string): Promise<BackupDownloadLink> {
    const link = await firstValueFrom(this.http.post<BackupDownloadLink>(`${this.base}/${id}/download-link`, null));
    return { url: resolveApiUrl(link.url), expiresAt: link.expiresAt };
  }

  async restore(id: string, confirmName: string): Promise<string> {
    const started = await firstValueFrom(this.http.post<{ restoreBackupId: string }>(`${this.base}/${id}/restore`, { confirmName }));
    return started.restoreBackupId;
  }

  async maintenance(): Promise<MaintenanceStatus> {
    const dto = await firstValueFrom(this.http.get<MaintenanceDto>(`${API_BASE}/system/maintenance`));
    return { active: dto.active ?? false, operation: dto.operation ?? null, startedAt: dto.startedAt ?? null, outcome: readOutcome(dto.outcome) };
  }
}

/** The link comes back relative to the API: a full address or a root path is kept, anything else hangs under the API base. */
export function resolveApiUrl(url: string): string {
  if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(url) || url.startsWith('/')) return url;
  return `${API_BASE}/${url.replace(/^\.?\//, '')}`;
}
