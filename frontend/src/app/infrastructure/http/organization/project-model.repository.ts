import { Injectable } from '@angular/core';
import { EntityId, ProjectModel, SerialUnit, SerialUnitStatus } from '@domain/models';
import { ProjectModelDraft, ProjectModelRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository, ifMatch, PagedDto } from '../http-repository';
import { firstOf, MAX_PROJECTS } from '../load-limits';

interface UnitDto {
  id: string;
  serial: string;
  status: SerialUnitStatus;
  note: string;
}

interface ModelDto {
  id: string;
  projectId: string;
  code: string;
  name: string;
  description: string;
  units: UnitDto[];
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpProjectModelRepository extends HttpRepository<ProjectModel, ModelDto, ProjectModelDraft> implements ProjectModelRepository {
  protected readonly path = '/models';

  protected fromDto(dto: ModelDto): ProjectModel {
    return {
      id: dto.id,
      projectId: dto.projectId,
      code: dto.code,
      name: dto.name,
      description: dto.description ?? '',
      units: (dto.units ?? []).map((u): SerialUnit => ({ id: u.id, serial: u.serial, status: u.status, note: u.note ?? '' })),
      createdAt: '',
      version: dto.version,
    };
  }

  protected toCreate(draft: ProjectModelDraft): unknown {
    return { code: draft.code || null, name: draft.name, description: draft.description };
  }

  protected toUpdate(entity: ProjectModel): unknown {
    return { code: entity.code, name: entity.name, description: entity.description };
  }

  /** Models are listed per project, so the list reads every project's models. */
  override async getAll(): Promise<ProjectModel[]> {
    const projects = await firstValueFrom(this.http.get<PagedDto<{ id: string }>>(`${API_BASE}/projects?page=1&pageSize=200`));
    const lists = await Promise.all(firstOf(this.coverage, 'models', projects.items, MAX_PROJECTS, projects.total).map((p) => firstValueFrom(this.http.get<ModelDto[]>(`${API_BASE}/projects/${p.id}/models`))));
    return lists.flat().map((dto) => this.fromDto(dto));
  }

  override async create(draft: ProjectModelDraft): Promise<ProjectModel> {
    return this.fromDto(await firstValueFrom(this.http.post<ModelDto>(`${API_BASE}/projects/${draft.projectId}/models`, this.toCreate(draft))));
  }

  async addUnits(model: ProjectModel, count: number): Promise<ProjectModel> {
    return this.fromDto(await firstValueFrom(this.http.post<ModelDto>(this.url(`/${model.id}/units`), { count }, { headers: ifMatch(await this.versionOf(model)) })));
  }

  async updateUnit(model: ProjectModel, unitId: EntityId, status: SerialUnitStatus, note: string): Promise<ProjectModel> {
    return this.fromDto(await firstValueFrom(this.http.put<ModelDto>(this.url(`/${model.id}/units/${unitId}`), { status, note }, { headers: ifMatch(await this.versionOf(model)) })));
  }

  async removeUnit(model: ProjectModel, unitId: EntityId): Promise<ProjectModel> {
    return this.fromDto(await firstValueFrom(this.http.delete<ModelDto>(this.url(`/${model.id}/units/${unitId}`), { headers: ifMatch(await this.versionOf(model)) })));
  }
}
