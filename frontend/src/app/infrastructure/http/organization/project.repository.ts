import { Injectable } from '@angular/core';
import { IsoDate, Project, ProjectStatus } from '@domain/models';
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
  createdAt?: string;
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpProjectRepository extends HttpRepository<Project, ProjectDto, ProjectDraft> implements ProjectRepository {
  protected readonly path = '/projects';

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
