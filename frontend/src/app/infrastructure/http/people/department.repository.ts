import { Injectable } from '@angular/core';
import { Department } from '@domain/models';
import { DepartmentRepository } from '@domain/ports/repositories';
import { HttpRepository } from '../http-repository';

interface DepartmentDto {
  id: string;
  name: string;
  icon: string;
  version: number;
  employeeCount?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpDepartmentRepository extends HttpRepository<Department, DepartmentDto> implements DepartmentRepository {
  protected readonly path = '/departments';

  protected fromDto(dto: DepartmentDto): Department {
    return { id: dto.id, name: dto.name, icon: dto.icon, version: dto.version, employeeCount: dto.employeeCount };
  }

  protected toCreate(draft: Omit<Department, 'id' | 'version'>): unknown {
    return { name: draft.name, icon: draft.icon };
  }

  protected toUpdate(entity: Department): unknown {
    return { name: entity.name, icon: entity.icon };
  }
}
