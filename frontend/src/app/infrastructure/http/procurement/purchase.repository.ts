import { Injectable } from '@angular/core';
import {
  ContactChannel,
  CustomFieldValue,
  EntityId,
  IsoDate,
  EtaRevision,
  McdmMatrix,
  PurchaseAward,
  PurchasePriority,
  PurchaseRequest,
  PurchaseStage,
  PurchaseStageKey,
  QualityResult,
  SupplierContact,
  SupplierQuote,
  Unit,
} from '@domain/models';
import { PurchaseListFilter, PurchaseListPage, PurchaseSegment, PurchaseSummary } from '@domain/ports/purchase-list';
import { AwardLine, PurchasableComponent, PurchaseDraft, PurchaseRepository, PurchaseStageChange } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch } from '../http-repository';

interface AwardDto {
  id: string;
  quoteId: string;
  supplierId: string;
  quantity: number;
  unitPrice: number;
  poNumber: string | null;
  poDate: IsoDate | null;
  poNote: string;
  eta: IsoDate | null;
  revisedEta: IsoDate | null;
  etaDriftDays: number;
  delayed: boolean;
  arrivedOn: IsoDate | null;
  arrivalNote: string;
  qualityResult: QualityResult | null;
  qualityDate: IsoDate | null;
  qualityNote: string;
  correctiveAction: string;
  receivedOn: IsoDate | null;
}

interface StageDto {
  key: string;
  skipped?: boolean;
  done: boolean;
  date: IsoDate | null;
  startDate: IsoDate | null;
  note: string;
}

interface ContactDto {
  id: string;
  rfqNumber: string;
  supplierId: string;
  contactedAt: IsoDate;
  channel: ContactChannel;
  expectedReplyDate: IsoDate | null;
  note: string;
  replied: boolean;
}

interface QuoteDto {
  id: string;
  supplierId: string;
  unitPrice: number;
  offeredQuantity: number;
  leadTimeDays: number;
  shippingCost: number;
  paymentTerms: string;
  warranty: string;
  validUntil: IsoDate | null;
  receivedAt: IsoDate | null;
  channel: ContactChannel;
  note: string;
}

interface PurchaseDto {
  id: string;
  number: string;
  title: string;
  projectId: string | null;
  projectCode: string | null;
  nodeId: string | null;
  materialId: string | null;
  warehouseId: string | null;
  quantity: number;
  unit: Unit;
  priority: PurchasePriority;
  supplierId: string | null;
  unitPrice: number | null;
  eta: IsoDate | null;
  revisedEta: IsoDate | null;
  qualityResult: QualityResult | null;
  correctiveAction: string;
  stages?: StageDto[];
  contacts?: ContactDto[];
  quotes?: QuoteDto[];
  awards?: AwardDto[];
  uncoveredQuantity?: number;
  etaRevisions?: { id: string; awardId: string | null; previousDate: IsoDate | null; newDate: IsoDate | null; reason: string; changedAt: string }[];
  component?: { code: string; name: string; productName: string; specificationFiles: { id: string; fileName: string; size: number }[] } | null;
  companyName?: string;
  mcdm?: { criteria: { id: string; name: string; weight: number }[]; scores: Record<string, Record<string, number>> };
  createdAt?: string;
  version?: number;
  customFields?: Record<string, CustomFieldValue> | null;
}

/** The server's query for each tab of the list. */
const SEGMENT_QUERY: Record<PurchaseSegment, Record<string, string>> = {
  all: {},
  quotes: { state: 'awaiting-quotes' },
  incoming: { state: 'incoming' },
  delayed: { state: 'late' },
  completed: { state: 'completed' },
  standalone: { withoutProject: 'true' },
};

const toKebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const toCamel = (key: string) => key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

@Injectable({ providedIn: 'root' })
export class HttpPurchaseRepository extends HttpRepository<PurchaseRequest, PurchaseDto, PurchaseDraft> implements PurchaseRepository {
  protected readonly path = '/purchases';
  // The list carries every record in full (one call, `?view=full`).
  protected override readonly fullList = true;

  async search(filter: PurchaseListFilter, page: number, pageSize: number): Promise<PurchaseListPage> {
    const params = new URLSearchParams({ ...SEGMENT_QUERY[filter.segment], page: String(page), pageSize: String(pageSize) });
    if (filter.q.trim()) params.set('q', filter.q.trim());
    if (filter.projectId) params.set('projectId', filter.projectId);
    if (filter.involving) params.set('involving', filter.involving);
    if (filter.awardedTo) params.set('supplierId', filter.awardedTo);
    return firstValueFrom(this.http.get<PurchaseListPage>(this.url(`?${params}`)));
  }

  forNode(nodeId: EntityId): Promise<PurchaseRequest[]> {
    return this.fullPage(`nodeId=${nodeId}`);
  }

  forProject(projectId: EntityId): Promise<PurchaseRequest[]> {
    return this.fullPage(`projectId=${projectId}&kind=component&pageSize=200`);
  }

  awaitingReceipt(): Promise<PurchaseRequest[]> {
    return this.fullPage('state=awaiting-receipt&pageSize=200');
  }

  private async fullPage(query: string): Promise<PurchaseRequest[]> {
    const result = await firstValueFrom(this.http.get<{ items: PurchaseDto[] }>(this.url(`?view=full&${query}`)));
    return result.items.map((dto) => this.fromDto(dto));
  }

  summary(): Promise<PurchaseSummary> {
    return firstValueFrom(this.http.get<PurchaseSummary>(this.url('/summary')));
  }

  protected fromDto(dto: PurchaseDto): PurchaseRequest {
    return {
      id: dto.id,
      number: dto.number,
      title: dto.title,
      projectId: dto.projectId,
      projectCode: dto.projectCode,
      nodeId: dto.nodeId,
      materialId: dto.materialId,
      warehouseId: dto.warehouseId,
      quantity: dto.quantity,
      unit: dto.unit,
      priority: dto.priority,
      supplierId: dto.supplierId,
      unitPrice: dto.unitPrice,
      stages: (dto.stages ?? []).map((s): PurchaseStage => ({ key: toCamel(s.key) as PurchaseStageKey, skipped: s.skipped ?? false, done: s.done, date: s.date, startDate: s.startDate, note: s.note ?? '', attachments: [] })),
      contacts: (dto.contacts ?? []).map((c): SupplierContact => ({ id: c.id, rfqNumber: c.rfqNumber ?? '', supplierId: c.supplierId, contactedAt: c.contactedAt, channel: c.channel, expectedReplyDate: c.expectedReplyDate, note: c.note ?? '', replied: c.replied })),
      quotes: (dto.quotes ?? []).map(
        (q): SupplierQuote => ({
          id: q.id,
          supplierId: q.supplierId,
          unitPrice: q.unitPrice,
          offeredQuantity: q.offeredQuantity,
          leadTimeDays: q.leadTimeDays,
          note: q.note ?? '',
          receivedAt: q.receivedAt,
          channel: q.channel,
          shippingCost: q.shippingCost,
          paymentTerms: q.paymentTerms ?? '',
          warranty: q.warranty ?? '',
          validUntil: q.validUntil,
        }),
      ),
      mcdm: { criteria: dto.mcdm?.criteria ?? [], scores: dto.mcdm?.scores ?? {} },
      awards: (dto.awards ?? []).map((a): PurchaseAward => ({ ...a, poNote: a.poNote ?? '', arrivalNote: a.arrivalNote ?? '', qualityNote: a.qualityNote ?? '', correctiveAction: a.correctiveAction ?? '' })),
      uncoveredQuantity: dto.uncoveredQuantity ?? 0,
      etaRevisions: (dto.etaRevisions ?? []).map((r): EtaRevision => ({ ...r })),
      component: dto.component ?? null,
      companyName: dto.companyName ?? '',
      eta: dto.eta,
      revisedEta: dto.revisedEta,
      qualityResult: dto.qualityResult,
      correctiveAction: dto.correctiveAction ?? '',
      customFields: dto.customFields ?? {},
      createdAt: (dto.createdAt ?? '').slice(0, 10),
      version: dto.version,
    };
  }

  protected toCreate(draft: PurchaseDraft): unknown {
    return {
      title: draft.title,
      quantity: draft.quantity,
      unit: draft.unit,
      priority: draft.priority,
      materialId: draft.materialId ?? null,
      warehouseId: draft.warehouseId ?? null,
      nodeId: draft.nodeId ?? null,
      note: draft.note ?? null,
    };
  }

  protected toUpdate(p: PurchaseRequest): unknown {
    return { title: p.title, quantity: p.quantity, unit: p.unit, priority: p.priority, warehouseId: p.warehouseId, eta: p.eta, revisedEta: p.revisedEta };
  }

  async setStage(p: PurchaseRequest, key: PurchaseStageKey, change: PurchaseStageChange): Promise<PurchaseRequest> {
    return this.send('put', p, `/stages/${toKebab(key)}`, { done: change.done, date: change.date ?? null, startDate: change.startDate ?? null, note: change.note ?? null, skip: change.skip ?? false });
  }

  async setMcdm(p: PurchaseRequest, mcdm: McdmMatrix): Promise<PurchaseRequest> {
    return this.send('put', p, '/mcdm', { criteria: mcdm.criteria, scores: mcdm.scores });
  }

  async setQuality(p: PurchaseRequest, result: QualityResult | null, correctiveAction: string): Promise<PurchaseRequest> {
    return this.send('put', p, '/quality', { result, correctiveAction });
  }

  async addQuote(p: PurchaseRequest, quote: Omit<SupplierQuote, 'id'>): Promise<PurchaseRequest> {
    return this.send('post', p, '/quotes', this.quoteBody(quote));
  }

  async updateQuote(p: PurchaseRequest, quoteId: EntityId, quote: Omit<SupplierQuote, 'id'>): Promise<PurchaseRequest> {
    return this.send('put', p, `/quotes/${quoteId}`, this.quoteBody(quote));
  }

  async removeQuote(p: PurchaseRequest, quoteId: EntityId): Promise<PurchaseRequest> {
    return this.send('delete', p, `/quotes/${quoteId}`);
  }

  async setAwards(p: PurchaseRequest, awards: readonly AwardLine[]): Promise<PurchaseRequest> {
    return this.send('put', p, '/awards', { awards });
  }

  async setOrder(p: PurchaseRequest, awardId: EntityId, date: IsoDate, note: string): Promise<PurchaseRequest> {
    return this.send('put', p, `/awards/${awardId}/order`, { date, note });
  }

  async setAwardEta(p: PurchaseRequest, awardId: EntityId, eta: IsoDate, revisedEta: IsoDate | null, reason: string): Promise<PurchaseRequest> {
    return this.send('put', p, `/awards/${awardId}/eta`, { eta, revisedEta, reason: reason || null });
  }

  async setArrival(p: PurchaseRequest, awardId: EntityId, date: IsoDate | null, note: string): Promise<PurchaseRequest> {
    return this.send('put', p, `/awards/${awardId}/arrival`, { date, note });
  }

  async setAwardQuality(
    p: PurchaseRequest,
    awardId: EntityId,
    result: QualityResult | null,
    date: IsoDate | null,
    note: string,
    correctiveAction: string,
  ): Promise<PurchaseRequest> {
    return this.send('put', p, `/awards/${awardId}/quality`, { result, date, note, correctiveAction });
  }

  async receiveAward(p: PurchaseRequest, awardId: EntityId, date: IsoDate | null): Promise<PurchaseRequest> {
    return this.send('post', p, `/awards/${awardId}/receive`, { date });
  }

  purchasableComponents(projectId: EntityId): Promise<PurchasableComponent[]> {
    return firstValueFrom(this.http.get<PurchasableComponent[]>(this.url(`/purchasable-components?projectId=${projectId}`)));
  }

  async addContact(p: PurchaseRequest, contact: Omit<SupplierContact, 'id' | 'rfqNumber'>): Promise<PurchaseRequest> {
    return this.send('post', p, '/contacts', this.contactBody(contact));
  }

  async updateContact(p: PurchaseRequest, contactId: EntityId, contact: Omit<SupplierContact, 'id' | 'rfqNumber'>): Promise<PurchaseRequest> {
    return this.send('put', p, `/contacts/${contactId}`, { ...this.contactBody(contact), replied: contact.replied });
  }

  async removeContact(p: PurchaseRequest, contactId: EntityId): Promise<PurchaseRequest> {
    return this.send('delete', p, `/contacts/${contactId}`);
  }

  private quoteBody(q: Omit<SupplierQuote, 'id'>): Record<string, unknown> {
    return {
      supplierId: q.supplierId,
      unitPrice: q.unitPrice,
      leadTimeDays: q.leadTimeDays,
      offeredQuantity: q.offeredQuantity,
      shippingCost: q.shippingCost,
      paymentTerms: q.paymentTerms,
      warranty: q.warranty,
      validUntil: q.validUntil,
      receivedAt: q.receivedAt,
      channel: q.channel,
      note: q.note,
    };
  }

  private contactBody(c: Omit<SupplierContact, 'id' | 'rfqNumber'>): Record<string, unknown> {
    return { supplierId: c.supplierId, contactedAt: c.contactedAt, channel: c.channel, expectedReplyDate: c.expectedReplyDate, note: c.note };
  }

  private async send(method: 'post' | 'put' | 'delete', p: PurchaseRequest, suffix: string, body?: unknown): Promise<PurchaseRequest> {
    const options = { headers: ifMatch(await this.versionOf(p)) };
    const url = this.url(`/${p.id}${suffix}`);
    const request =
      method === 'post' ? this.http.post<PurchaseDto>(url, body ?? null, options) : method === 'put' ? this.http.put<PurchaseDto>(url, body, options) : this.http.delete<PurchaseDto>(url, options);
    return this.fromDto(await firstValueFrom(request));
  }
}
