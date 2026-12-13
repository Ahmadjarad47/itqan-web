import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { AuditAction, AuditEntry, AuditFilter, AuditLogPage, AuditValues } from '@domain/models';
import { AuditLogGateway } from '@domain/ports/audit-log.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';

interface AuditEntryDto {
  id: string;
  at: string;
  entity: string;
  entityId: string;
  action?: AuditAction;
  user?: { id: string; name: string } | null;
  recordName?: string | null;
  before?: AuditValues | null;
  after?: AuditValues | null;
}

interface AuditLogPageDto {
  items?: AuditEntryDto[];
  page?: number;
  pageSize?: number;
  total?: number;
}

const fromDto = (dto: AuditEntryDto): AuditEntry => ({
  id: dto.id,
  at: dto.at,
  entity: dto.entity,
  entityId: dto.entityId,
  action: dto.action ?? 'update',
  user: dto.user ?? null,
  recordName: dto.recordName ?? '',
  before: dto.before ?? null,
  after: dto.after ?? null,
});

/** Start of a local day (`yyyy-MM-dd`), `days` later, as an instant the server compares with. */
export function localDayStart(day: string, days = 0): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date + days).toISOString();
}

/** The filter as query parameters: `to` is the end of its whole day, so the server gets the next day's start. */
export function auditParams(filter: AuditFilter, page: number, pageSize: number): HttpParams {
  let params = new HttpParams().set('page', page).set('pageSize', pageSize);
  if (filter.entity) params = params.set('entity', filter.entity);
  if (filter.action) params = params.set('action', filter.action);
  if (filter.userId) params = params.set('userId', filter.userId);
  if (filter.entityId) params = params.set('entityId', filter.entityId);
  if (filter.from) params = params.set('from', localDayStart(filter.from));
  if (filter.to) params = params.set('to', localDayStart(filter.to, 1));
  return params;
}

@Injectable({ providedIn: 'root' })
export class HttpAuditLogGateway extends AuditLogGateway {
  private readonly http = inject(HttpClient);

  async search(filter: AuditFilter, page: number, pageSize: number): Promise<AuditLogPage> {
    const dto = await firstValueFrom(
      this.http.get<AuditLogPageDto>(`${API_BASE}/system/audit-log`, { params: auditParams(filter, page, pageSize) }),
    );
    return {
      items: (dto.items ?? []).map(fromDto),
      page: dto.page ?? page,
      pageSize: dto.pageSize ?? pageSize,
      total: dto.total ?? 0,
    };
  }
}
