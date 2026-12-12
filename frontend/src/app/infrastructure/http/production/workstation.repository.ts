import { Injectable } from '@angular/core';
import { EntityId, IsoDate, Workstation, WorkstationRate } from '@domain/models';
import { WorkstationDraft, WorkstationRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch } from '../http-repository';

interface WorkstationDto {
  id: string;
  code: string;
  name: string;
  hourlyRate: number;
  departmentId?: string | null;
  lineId?: string | null;
  rates?: { id: string; rate: number; effectiveFrom: IsoDate; inForce: boolean }[];
  version: number;
}

@Injectable({ providedIn: 'root' })
export class HttpWorkstationRepository extends HttpRepository<Workstation, WorkstationDto, WorkstationDraft> implements WorkstationRepository {
  protected readonly path = '/workstations';

  async operationCounts(): Promise<ReadonlyMap<string, number>> {
    const rows = await firstValueFrom(this.http.get<{ id: string; operationCount: number }[]>(this.url()));
    return new Map(rows.map((row) => [row.id, row.operationCount]));
  }

  protected fromDto(dto: WorkstationDto): Workstation {
    return {
      id: dto.id,
      code: dto.code,
      name: dto.name,
      hourlyRate: dto.hourlyRate,
      departmentId: dto.departmentId ?? null,
      lineId: dto.lineId ?? null,
      rates: (dto.rates ?? []).map((r): WorkstationRate => ({ id: r.id, rate: r.rate, effectiveFrom: r.effectiveFrom, inForce: r.inForce })),
      version: dto.version,
    };
  }

  protected toCreate(draft: WorkstationDraft): unknown {
    return { code: draft.code, name: draft.name, hourlyRate: draft.hourlyRate, departmentId: draft.departmentId, lineId: draft.lineId };
  }

  protected toUpdate(entity: Workstation): unknown {
    // The price is not part of an edit (spec 12): it has its own history.
    return { code: entity.code, name: entity.name, departmentId: entity.departmentId, lineId: entity.lineId };
  }

  async addRate(station: Workstation, rate: number, effectiveFrom: IsoDate): Promise<Workstation> {
    const headers = ifMatch(await this.versionOf(station));
    return this.fromDto(await firstValueFrom(this.http.post<WorkstationDto>(this.url(`/${station.id}/rates`), { rate, effectiveFrom }, { headers })));
  }

  async removeRate(station: Workstation, rateId: EntityId): Promise<Workstation> {
    const headers = ifMatch(await this.versionOf(station));
    return this.fromDto(await firstValueFrom(this.http.delete<WorkstationDto>(this.url(`/${station.id}/rates/${rateId}`), { headers })));
  }
}
