import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  HierarchyModel,
  HierarchyProject,
  HierarchyReport,
  PoolQuery,
  PoolReport,
  ProductionReportsGateway,
  ScheduleItem,
  ScheduleQuery,
} from '@domain/ports/production-reports.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';

// The server's JSON is already in the shape of the port's interfaces (camelCase, kebab-case enums, `yyyy-MM-dd` dates);
// the adapter only fills the lists a response may leave out.
type HierarchyDto = Partial<Omit<HierarchyReport, 'company'>> & { company?: HierarchyReport['company'] | null };
type PoolDto = Partial<PoolReport>;

const project = (dto: HierarchyProject): HierarchyProject => ({ ...dto, models: (dto.models ?? []).map((m): HierarchyModel => ({ ...m })) });

export function toParams(values: Record<string, string | null | undefined>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(values)) if (value) params = params.set(key, value);
  return params;
}

@Injectable({ providedIn: 'root' })
export class HttpProductionReportsGateway extends ProductionReportsGateway {
  private readonly http = inject(HttpClient);

  async hierarchy(): Promise<HierarchyReport> {
    const dto = await firstValueFrom(this.http.get<HierarchyDto>(`${API_BASE}/hierarchy`));
    return {
      company: dto.company ?? { code: '', name: '' },
      programs: (dto.programs ?? []).map((program) => ({ ...program, projects: (program.projects ?? []).map(project) })),
      unassignedProjects: (dto.unassignedProjects ?? []).map(project),
    };
  }

  async schedule(query: ScheduleQuery): Promise<readonly ScheduleItem[]> {
    const params = toParams({ projectId: query.projectId, from: query.from, to: query.to });
    return (await firstValueFrom(this.http.get<ScheduleItem[] | null>(`${API_BASE}/production/schedule`, { params }))) ?? [];
  }

  async pool(query: PoolQuery): Promise<PoolReport> {
    const params = toParams({ projectId: query.projectId, state: query.state, page: query.page?.toString(), pageSize: query.pageSize?.toString() });
    const dto = await firstValueFrom(this.http.get<PoolDto>(`${API_BASE}/production/pool`, { params }));
    const items = dto.items ?? [];
    return {
      counts: dto.counts ?? { all: 0, unplanned: 0, running: 0, late: 0, done: 0 },
      items,
      page: dto.page ?? 1,
      pageSize: dto.pageSize ?? items.length,
      total: dto.total ?? items.length,
      totals: dto.totals ?? { components: 0, operations: 0, plannedHours: 0, externalOperations: 0 },
    };
  }
}
