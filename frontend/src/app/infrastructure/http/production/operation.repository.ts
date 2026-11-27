import { Injectable } from '@angular/core';
import { ConsumableUsage, CustomFieldValue, EntityId, IsoDate, OperationInput, OperationInputKind, OperationLocation, ProgressMode, QcStatus, RoutingOperation } from '@domain/models';
import { OperationDraft, OperationRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository, ifMatch } from '../http-repository';

interface OperationDto {
  id: string;
  nodeId: string;
  sequence: number;
  name: string;
  description: string;
  location: OperationLocation;
  workstationId: string | null;
  departmentId: string | null;
  companyHourlyRate: number;
  subcontractor: string;
  externalUnitCost: number;
  earliestStart: IsoDate;
  latestFinish: IsoDate;
  plannedHours: number;
  actualHours: number;
  setupMinutes: number;
  runMinutesPerUnit: number;
  instructions: string;
  inputs: { kind: OperationInputKind; refId: string; quantity: number }[];
  consumables: { materialId: string; quantity: number }[];
  consumablesPosted: boolean;
  progressMode: ProgressMode;
  progressPercent: number;
  completedQuantity: number;
  completed: boolean;
  actualFinish: IsoDate | null;
  onTime: boolean;
  delayReason: string;
  qcStatus: QcStatus;
  qcNote: string;
  reworkSequence: number | null;
  version: number;
  customFields?: Record<string, CustomFieldValue> | null;
}

interface PoolDto {
  items: { nodeId: string; operationCount: number }[];
}

const PLANNING = [
  'sequence', 'name', 'description', 'location', 'workstationId', 'departmentId', 'companyHourlyRate', 'subcontractor', 'externalUnitCost',
  'earliestStart', 'latestFinish', 'plannedHours', 'setupMinutes', 'runMinutesPerUnit', 'instructions', 'inputs', 'consumables',
] as const;
const PROGRESS = ['progressMode', 'progressPercent', 'completedQuantity', 'actualHours', 'onTime', 'delayReason'] as const;

@Injectable({ providedIn: 'root' })
export class HttpOperationRepository extends HttpRepository<RoutingOperation, OperationDto, OperationDraft> implements OperationRepository {
  protected readonly path = '/operations';

  protected fromDto(dto: OperationDto): RoutingOperation {
    return {
      id: dto.id,
      nodeId: dto.nodeId,
      sequence: dto.sequence,
      name: dto.name,
      description: dto.description ?? '',
      location: dto.location,
      subcontractor: dto.subcontractor ?? '',
      externalUnitCost: dto.externalUnitCost,
      workstationId: dto.workstationId,
      departmentId: dto.departmentId,
      companyHourlyRate: dto.companyHourlyRate,
      inputs: (dto.inputs ?? []).map((i): OperationInput => ({ kind: i.kind, refId: i.refId, quantity: i.quantity })),
      earliestStart: dto.earliestStart,
      latestFinish: dto.latestFinish,
      plannedHours: dto.plannedHours,
      actualHours: dto.actualHours,
      setupMinutes: dto.setupMinutes,
      runMinutesPerUnit: dto.runMinutesPerUnit,
      consumables: (dto.consumables ?? []).map((c): ConsumableUsage => ({ materialId: c.materialId, quantity: c.quantity })),
      instructions: dto.instructions ?? '',
      completed: dto.completed,
      onTime: dto.onTime,
      actualFinish: dto.actualFinish,
      delayReason: dto.delayReason ?? '',
      progressMode: dto.progressMode,
      progressPercent: dto.progressPercent,
      completedQuantity: dto.completedQuantity,
      qcStatus: dto.qcStatus,
      qcNote: dto.qcNote ?? '',
      reworkSequence: dto.reworkSequence,
      consumablesPosted: dto.consumablesPosted,
      customFields: dto.customFields ?? {},
      version: dto.version,
    };
  }

  protected toCreate(draft: OperationDraft): unknown {
    return {};
  }

  protected toUpdate(op: RoutingOperation): unknown {
    return {
      sequence: op.sequence,
      name: op.name,
      description: op.description,
      location: op.location,
      workstationId: op.workstationId,
      departmentId: op.departmentId,
      companyHourlyRate: op.companyHourlyRate,
      subcontractor: op.subcontractor,
      externalUnitCost: op.externalUnitCost,
      earliestStart: op.earliestStart,
      latestFinish: op.latestFinish,
      plannedHours: op.plannedHours,
      setupMinutes: op.setupMinutes,
      runMinutesPerUnit: op.runMinutesPerUnit,
      instructions: op.instructions,
      // The server knows components and other operations as inputs; raw materials belong to the component's own list.
      inputs: op.inputs.filter((i) => i.kind !== 'material').map((i) => ({ kind: i.kind, refId: i.refId, quantity: i.quantity })),
      consumables: op.consumables.map((c) => ({ materialId: c.materialId, quantity: c.quantity })),
    };
  }

  /** Operations are listed per component; the pool names the components that have a route. */
  override async getAll(): Promise<RoutingOperation[]> {
    const pool = await firstValueFrom(this.http.get<PoolDto>(`${API_BASE}/production/pool`));
    const nodes = pool.items.filter((item) => item.operationCount > 0).map((item) => item.nodeId);
    return (await Promise.all(nodes.map((id) => this.forNode(id)))).flat();
  }

  async forNode(nodeId: EntityId): Promise<RoutingOperation[]> {
    const route = await firstValueFrom(this.http.get<{ operations: OperationDto[] }>(`${API_BASE}/nodes/${nodeId}/operations`));
    return route.operations.map((dto) => this.fromDto(dto));
  }

  override async create(draft: OperationDraft): Promise<RoutingOperation> {
    return this.fromDto(await firstValueFrom(this.http.post<OperationDto>(`${API_BASE}/nodes/${draft.nodeId}/operations`, this.toCreate(draft))));
  }

  /**
   * Saves the fields in `changes` on top of the server's current copy. Planning, progress, completion and quality are
   * separate endpoints, so a change that touches several of them runs them one after another.
   */
  async updateFields(op: RoutingOperation, changes: Partial<RoutingOperation>): Promise<RoutingOperation> {
    let saved = await this.get(op.id);
    const touches = (keys: readonly (keyof RoutingOperation)[]) => keys.some((key) => key in changes);
    const merged = (keys: readonly (keyof RoutingOperation)[]) => ({ ...saved, ...Object.fromEntries(keys.filter((key) => key in changes).map((key) => [key, changes[key]])) }) as RoutingOperation;

    if (touches(PLANNING)) {
      saved = this.fromDto(await firstValueFrom(this.http.put<OperationDto>(this.url(`/${op.id}`), this.toUpdate(merged(PLANNING)), { headers: ifMatch(saved.version) })));
    }
    if (touches(PROGRESS)) {
      const next = merged(PROGRESS);
      const body = {
        progressMode: next.progressMode,
        progressPercent: next.progressPercent,
        completedQuantity: next.completedQuantity,
        actualHours: next.actualHours,
        onTime: next.onTime,
        delayReason: next.delayReason,
      };
      saved = this.fromDto(await firstValueFrom(this.http.put<OperationDto>(this.url(`/${op.id}/progress`), body, { headers: ifMatch(saved.version) })));
    }
    // A quality rejection reopens the operation itself, so it is not sent as a separate completion change.
    if (touches(['completed', 'actualFinish']) && changes.qcStatus !== 'rejected') {
      const completed = 'completed' in changes ? !!changes.completed : saved.completed;
      const body = { completed, actualFinish: completed ? (changes.actualFinish ?? null) : null };
      saved = this.fromDto(await firstValueFrom(this.http.put<OperationDto>(this.url(`/${op.id}/completion`), body, { headers: ifMatch(saved.version) })));
    }
    if (changes.qcStatus === 'passed') {
      saved = this.fromDto(await firstValueFrom(this.http.post<OperationDto>(this.url(`/${op.id}/qc/pass`), null, { headers: ifMatch(saved.version) })));
    } else if (changes.qcStatus === 'rejected') {
      const body = { reworkSequence: changes.reworkSequence ?? saved.sequence, note: changes.qcNote ?? '' };
      saved = this.fromDto(await firstValueFrom(this.http.post<OperationDto>(this.url(`/${op.id}/qc/reject`), body, { headers: ifMatch(saved.version) })));
    }
    // The quality note and the rework step travel with the pass or reject command; until then they are only held on screen.
    if (!changes.qcStatus && ('qcNote' in changes || 'reworkSequence' in changes)) {
      saved = { ...saved, qcNote: 'qcNote' in changes ? (changes.qcNote ?? '') : saved.qcNote, reworkSequence: 'reworkSequence' in changes ? (changes.reworkSequence ?? null) : saved.reworkSequence };
    }
    return saved;
  }
}
