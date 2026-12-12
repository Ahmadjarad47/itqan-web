import { Injectable } from '@angular/core';
import { EntityId, StationOperation } from '@domain/models';
import { StationOperationDraft, StationOperationRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch } from '../http-repository';

export interface StationOperationDto {
  id: string;
  workstationId: string;
  workstationCode?: string;
  workstationName?: string;
  order: number;
  name: string;
  setupMinutes: number;
  runMinutesPerUnit: number;
  version: number;
}

export function stationOperationFromDto(dto: StationOperationDto): StationOperation {
  return {
    id: dto.id,
    workstationId: dto.workstationId,
    workstationCode: dto.workstationCode ?? '',
    workstationName: dto.workstationName ?? '',
    order: dto.order,
    name: dto.name,
    setupMinutes: dto.setupMinutes,
    runMinutesPerUnit: dto.runMinutesPerUnit,
    version: dto.version,
  };
}

/** Part 21: the operations usually done on each station, their own table (row by row, ETag per row). */
@Injectable({ providedIn: 'root' })
export class HttpStationOperationRepository
  extends HttpRepository<StationOperation, StationOperationDto, StationOperationDraft>
  implements StationOperationRepository
{
  protected readonly path = '/station-operations';

  protected fromDto(dto: StationOperationDto): StationOperation {
    return stationOperationFromDto(dto);
  }

  protected toCreate(draft: StationOperationDraft): unknown {
    return { workstationId: draft.workstationId, name: draft.name, setupMinutes: draft.setupMinutes, runMinutesPerUnit: draft.runMinutesPerUnit };
  }

  protected toUpdate(operation: StationOperation): unknown {
    return {
      workstationId: operation.workstationId,
      name: operation.name,
      setupMinutes: operation.setupMinutes,
      runMinutesPerUnit: operation.runMinutesPerUnit,
    };
  }

  async copy(workstationId: EntityId, operationIds: readonly EntityId[]): Promise<StationOperation[]> {
    const rows = await firstValueFrom(this.http.post<StationOperationDto[]>(this.url('/copy'), { workstationId, operationIds: [...operationIds] }));
    return rows.map((dto) => this.fromDto(dto));
  }

  async move(operation: StationOperation, step: -1 | 1): Promise<StationOperation> {
    const headers = ifMatch(await this.versionOf(operation));
    return this.fromDto(await firstValueFrom(this.http.put<StationOperationDto>(this.url(`/${operation.id}/move`), { step }, { headers })));
  }
}
