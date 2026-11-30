import { Injectable } from '@angular/core';
import { Workstation } from '@domain/models';
import { WorkstationRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository } from '../http-repository';

interface WorkstationDto {
  id: string;
  code: string;
  name: string;
  hourlyRate: number;
  departmentId: string;
  version: number;
}

@Injectable({ providedIn: 'root' })
export class HttpWorkstationRepository extends HttpRepository<Workstation, WorkstationDto> implements WorkstationRepository {
  protected readonly path = '/workstations';

  async operationCounts(): Promise<ReadonlyMap<string, number>> {
    const rows = await firstValueFrom(this.http.get<{ id: string; operationCount: number }[]>(this.url()));
    return new Map(rows.map((row) => [row.id, row.operationCount]));
  }

  protected fromDto(dto: WorkstationDto): Workstation {
    return { id: dto.id, code: dto.code, name: dto.name, hourlyRate: dto.hourlyRate, departmentId: dto.departmentId, version: dto.version };
  }

  protected toCreate(draft: Omit<Workstation, 'id' | 'version'>): unknown {
    return { code: draft.code, name: draft.name, hourlyRate: draft.hourlyRate, departmentId: draft.departmentId };
  }

  protected toUpdate(entity: Workstation): unknown {
    return { code: entity.code, name: entity.name, hourlyRate: entity.hourlyRate, departmentId: entity.departmentId };
  }
}
