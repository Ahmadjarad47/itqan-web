import { firstValueFrom } from 'rxjs';
import { ProjectCardCounts, ProjectCardFilter, ProjectCardPage } from '@domain/ports/project-cards';
import { Injectable } from '@angular/core';
import { EntityId, IsoDate, ProductionCopyDraft, ProductionCopyPreview, ProductionCopyResult, Project, ProjectKind, ProjectStatus } from '@domain/models';
import { ProjectDraft, ProjectRepository } from '@domain/ports/repositories';
import { HttpRepository } from '../http-repository';

interface ProjectDto {
  id: string;
  code: string;
  name: string;
  customer: string;
  programId: string | null;
  productionQuantity: number;
  dueDate: IsoDate;
  status: ProjectStatus;
  rootNodeId: string | null;
  kind?: ProjectKind;
  sourceProjectId?: string | null;
  sourceCode?: string | null;
  copyNumber?: number | null;
  createdAt?: string;
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpProjectRepository extends HttpRepository<Project, ProjectDto, ProjectDraft> implements ProjectRepository {
  protected readonly path = '/projects';

  /** The whole list: templates and production copies, for the pages that read project names (tasks, procurement, costing, ...). */
  override async getAll(): Promise<Project[]> {
    const [templates, copies] = await Promise.all([this.readAll('kind=template', 'projects'), this.readAll('kind=production', 'projects-production')]);
    return [...templates, ...copies];
  }

  async previewProductionCopy(templateId: EntityId, code: string): Promise<ProductionCopyPreview> {
    const dto = await firstValueFrom(this.http.get<Partial<ProductionCopyPreview>>(this.url(`/${templateId}/production-copy/preview`), { params: { code } }));
    return {
      nodeCount: dto.nodeCount ?? 0,
      variableCount: dto.variableCount ?? 0,
      versionCount: dto.versionCount ?? 0,
      impactCount: dto.impactCount ?? 0,
      fileCount: dto.fileCount ?? 0,
      fileBytes: dto.fileBytes ?? 0,
      operationCount: dto.operationCount ?? 0,
      prefix: dto.prefix ?? '',
      conflicts: dto.conflicts ?? [],
    };
  }

  createProductionCopy(templateId: EntityId, draft: ProductionCopyDraft): Promise<ProductionCopyResult> {
    return firstValueFrom(
      this.http.post<ProductionCopyResult>(this.url(`/${templateId}/production-copies`), {
        code: draft.code,
        name: draft.name,
        productionQuantity: draft.productionQuantity,
        dueDate: draft.dueDate,
      }),
    );
  }

  async cards(filter: ProjectCardFilter, page: number, pageSize: number): Promise<ProjectCardPage> {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (filter.kind) params.set('kind', filter.kind);
    if (filter.program === 'none') params.set('withoutProgram', 'true');
    else if (filter.program) params.set('programId', filter.program);
    const reply = await firstValueFrom(
      this.http.get<{ counts: ProjectCardCounts; page: Omit<ProjectCardPage, 'counts'> }>(this.url(`/cards?${params}`)),
    );
    return { items: reply.page.items, page: reply.page.page, pageSize: reply.page.pageSize, total: reply.page.total, counts: reply.counts };
  }

  protected fromDto(dto: ProjectDto): Project {
    return {
      id: dto.id,
      code: dto.code,
      name: dto.name,
      customer: dto.customer,
      programId: dto.programId,
      rootNodeId: dto.rootNodeId ?? '',
      productionQuantity: dto.productionQuantity,
      dueDate: dto.dueDate,
      status: dto.status,
      kind: dto.kind ?? 'template',
      sourceProjectId: dto.sourceProjectId ?? null,
      sourceCode: dto.sourceCode ?? null,
      copyNumber: dto.copyNumber ?? null,
      createdAt: (dto.createdAt ?? '').slice(0, 10),
      version: dto.version,
    };
  }

  protected toCreate(draft: ProjectDraft): unknown {
    return {
      code: draft.code,
      name: draft.name,
      customer: draft.customer,
      programId: draft.programId,
      productionQuantity: draft.productionQuantity,
      dueDate: draft.dueDate,
      discipline: draft.discipline,
      description: draft.description,
    };
  }

  protected toUpdate(entity: Project): unknown {
    return {
      name: entity.name,
      customer: entity.customer,
      programId: entity.programId,
      productionQuantity: entity.productionQuantity,
      dueDate: entity.dueDate,
      status: entity.status,
    };
  }
}
