import { Injectable } from '@angular/core';
import {
  ConsumableUsage,
  CustomFieldValue,
  EntityId,
  IsoDate,
  LineStationPick,
  OperationCostMode,
  OperationGroup,
  OperationInput,
  OperationInputKind,
  OperationLocation,
  ProgressMode,
  QcStatus,
  RoutingOperation,
} from '@domain/models';
import { OperationDraft, OperationRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository, ifMatch } from '../http-repository';


interface GroupDto {
  id: string;
  nodeId: string;
  unitCost: number;
  operationIds: string[];
  startDate: IsoDate;
  finishDate: IsoDate;
  version: number;
}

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
  costMode?: OperationCostMode;
  lumpUnitCost?: number;
  machineHourlyRate?: number;
  workerHourlyRate?: number;
  groupId?: string | null;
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


const PLANNING = [
  'sequence', 'name', 'description', 'location', 'workstationId', 'departmentId', 'companyHourlyRate', 'subcontractor', 'externalUnitCost',
  'costMode', 'lumpUnitCost', 'machineHourlyRate', 'workerHourlyRate',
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
      costMode: dto.costMode ?? 'hourly',
      lumpUnitCost: dto.lumpUnitCost ?? 0,
      machineHourlyRate: dto.machineHourlyRate ?? 0,
      workerHourlyRate: dto.workerHourlyRate ?? 0,
      groupId: dto.groupId ?? null,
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

  protected toUpdate(op: RoutingOperation, newStation = false): unknown {
    return {
      sequence: op.sequence,
      name: op.name,
      description: op.description,
      location: op.location,
      workstationId: op.workstationId,
      departmentId: op.departmentId,
      companyHourlyRate: op.companyHourlyRate,
      costMode: op.costMode,
      lumpUnitCost: op.costMode === 'lump' ? op.lumpUnitCost : null,
      // Spec 12, L4: choosing another station without a price of our own takes that station's price of today (the server copies it).
      machineHourlyRate: newStation ? null : op.machineHourlyRate,
      workerHourlyRate: op.workerHourlyRate,
      subcontractor: op.subcontractor,
      externalUnitCost: op.externalUnitCost,
      earliestStart: op.earliestStart,
      latestFinish: op.latestFinish,
      plannedHours: op.plannedHours,
      setupMinutes: op.setupMinutes,
      runMinutesPerUnit: op.runMinutesPerUnit,
      instructions: op.instructions,
      inputs: op.inputs.map((i) => ({ kind: i.kind, refId: i.refId, quantity: i.quantity })),
      consumables: op.consumables.map((c) => ({ materialId: c.materialId, quantity: c.quantity })),
    };
  }

  async forNode(nodeId: EntityId): Promise<RoutingOperation[]> {
    const route = await firstValueFrom(this.http.get<{ operations: OperationDto[] }>(`${API_BASE}/nodes/${nodeId}/operations`));
    return route.operations.map((dto) => this.fromDto(dto));
  }

  async route(nodeId: EntityId): Promise<{ operations: RoutingOperation[]; groups: OperationGroup[] }> {
    const route = await firstValueFrom(this.http.get<{ operations: OperationDto[]; groups?: GroupDto[] }>(`${API_BASE}/nodes/${nodeId}/operations`));
    return { operations: route.operations.map((dto) => this.fromDto(dto)), groups: (route.groups ?? []).map((g) => this.groupFromDto(g)) };
  }

  async createGroup(nodeId: EntityId, operationIds: readonly EntityId[], unitCost: number): Promise<OperationGroup> {
    return this.groupFromDto(await firstValueFrom(this.http.post<GroupDto>(`${API_BASE}/nodes/${nodeId}/operation-groups`, { operationIds, unitCost })));
  }

  async updateGroup(group: OperationGroup, unitCost: number): Promise<OperationGroup> {
    return this.groupFromDto(await firstValueFrom(this.http.put<GroupDto>(`${API_BASE}/operation-groups/${group.id}`, { unitCost }, { headers: ifMatch(group.version) })));
  }

  async deleteGroup(group: OperationGroup): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${API_BASE}/operation-groups/${group.id}`, { headers: ifMatch(group.version) }));
  }

  private groupFromDto(dto: GroupDto): OperationGroup {
    return { id: dto.id, nodeId: dto.nodeId, unitCost: dto.unitCost, operationIds: dto.operationIds, startDate: dto.startDate, finishDate: dto.finishDate, version: dto.version };
  }

  async addFromLine(nodeId: EntityId, lineId: EntityId, picks: readonly LineStationPick[]): Promise<RoutingOperation[]> {
    const stations = picks.map((p) => ({ workstationId: p.workstationId, operationIds: [...p.operationIds] }));
    const added = await firstValueFrom(this.http.post<OperationDto[]>(`${API_BASE}/nodes/${nodeId}/operations/from-line`, { lineId, stations }));
    return added.map((dto) => this.fromDto(dto));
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
      const next = merged(PLANNING);
      const newStation = 'workstationId' in changes && !('machineHourlyRate' in changes) && next.workstationId !== saved.workstationId;
      saved = this.fromDto(await firstValueFrom(this.http.put<OperationDto>(this.url(`/${op.id}`), this.toUpdate(next, newStation), { headers: ifMatch(saved.version) })));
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
