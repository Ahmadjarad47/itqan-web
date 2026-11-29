import { HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { RequisitionFilter, RequisitionPage } from '@domain/ports/requisition-board';
import { RequisitionCounts } from '@domain/ports/repositories';
import { EntityId, IsoDate, Requisition, RequisitionLine, RequisitionStatus } from '@domain/models';
import { RequisitionDraft, RequisitionIssueLine, RequisitionRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch, PagedDto } from '../http-repository';

interface RequisitionDto {
  id: string;
  number: string;
  origin: 'system' | 'paper';
  departmentId: string | null;
  requester: string;
  projectId: string | null;
  requestDate: IsoDate;
  dueDate: IsoDate;
  warehouseId: string | null;
  status: RequisitionStatus;
  notes: string;
  deliveredAt: IsoDate | null;
  lines: { id: string; materialId: string; materialCode?: string; available?: number; quantity: number; note: string }[];
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpRequisitionRepository extends HttpRepository<Requisition, RequisitionDto, RequisitionDraft> implements RequisitionRepository {
  protected readonly path = '/requisitions';
  protected override readonly fullList = true;

  async counts(): Promise<RequisitionCounts> {
    return (await firstValueFrom(this.http.get<{ counts: RequisitionCounts }>(this.url('?pageSize=1')))).counts;
  }

  async search(filter: RequisitionFilter, page: number, pageSize: number): Promise<RequisitionPage> {
    let params = new HttpParams().set('view', 'full').set('sort', filter.sort ?? 'request').set('page', page).set('pageSize', pageSize);
    if (filter.status) params = params.set('status', filter.status);
    if (filter.q?.trim()) params = params.set('q', filter.q.trim());
    const response = await firstValueFrom(this.http.get<{ counts: RequisitionCounts; page: PagedDto<RequisitionDto> }>(this.url(), { params }));
    return {
      counts: response.counts,
      page: response.page.page,
      pageSize: response.page.pageSize,
      total: response.page.total,
      items: response.page.items.map((dto) => ({
        requisition: this.fromDto(dto),
        cards: (dto.lines ?? []).map((l) => ({ materialId: l.materialId, code: l.materialCode ?? '', stock: l.available ?? 0 })),
      })),
    };
  }

  protected fromDto(dto: RequisitionDto): Requisition {
    return {
      id: dto.id,
      number: dto.number,
      origin: dto.origin,
      departmentId: dto.departmentId,
      requester: dto.requester ?? '',
      projectId: dto.projectId,
      requestDate: dto.requestDate,
      dueDate: dto.dueDate,
      warehouseId: dto.warehouseId,
      status: dto.status,
      lines: (dto.lines ?? []).map((l): RequisitionLine => ({ id: l.id, materialId: l.materialId, quantity: l.quantity, note: l.note ?? '' })),
      notes: dto.notes ?? '',
      deliveredAt: dto.deliveredAt,
      version: dto.version,
    };
  }

  protected toCreate(draft: RequisitionDraft): unknown {
    return {
      origin: draft.origin,
      number: draft.number ?? null,
      departmentId: draft.departmentId,
      requester: draft.requester,
      projectId: draft.projectId,
      requestDate: draft.requestDate,
      dueDate: draft.dueDate,
      warehouseId: draft.warehouseId,
      notes: draft.notes,
      lines: draft.lines.map((l) => ({ materialId: l.materialId, quantity: l.quantity, note: l.note })),
    };
  }

  protected toUpdate(r: Requisition): unknown {
    return {
      departmentId: r.departmentId,
      requester: r.requester,
      projectId: r.projectId,
      requestDate: r.requestDate,
      dueDate: r.dueDate,
      warehouseId: r.warehouseId,
      notes: r.notes,
      lines: r.lines.map((l) => ({ materialId: l.materialId, quantity: l.quantity, note: l.note })),
    };
  }

  async setStatus(r: Requisition, status: RequisitionStatus): Promise<Requisition> {
    return this.fromDto(await firstValueFrom(this.http.put<RequisitionDto>(this.url(`/${r.id}/status`), { status }, { headers: ifMatch(await this.versionOf(r)) })));
  }

  async issue(r: Requisition, date: IsoDate, lines: readonly RequisitionIssueLine[]): Promise<Requisition> {
    const body = {
      date,
      lines: lines.map((line) => ({
        lineId: line.lineId,
        warehouseId: line.warehouseId,
        shelfId: line.shelfId,
        quantity: line.quantity,
        sellPrice: line.sellPrice ?? null,
      })),
    };
    return this.fromDto(await firstValueFrom(this.http.post<RequisitionDto>(this.url(`/${r.id}/issue`), body, { headers: ifMatch(await this.versionOf(r)) })));
  }

  async lineIdOf(r: Requisition, materialId: EntityId): Promise<EntityId | undefined> {
    return r.lines.find((l) => l.materialId === materialId)?.id;
  }
}
