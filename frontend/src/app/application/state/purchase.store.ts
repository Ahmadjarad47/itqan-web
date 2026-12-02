import { computed, inject, Injectable, signal } from '@angular/core';
import {
  Attachment,
  EntityId,
  IsoDate,
  McdmCriterion,
  PurchaseRequest,
  PurchaseStage,
  PurchaseStageKey,
  QualityResult,
  SupplierContact,
  SupplierQuote,
} from '@domain/models';
import { PurchaseListFilter, PurchaseListPage, PurchaseSummary } from '@domain/ports/purchase-list';
import { AwardLine, PurchasableComponent, PurchaseDraft, PurchaseRepository } from '@domain/ports/repositories';
import { AttachmentStore } from './attachment.store';
import { RemoteEntityStore } from './entity-store';

export type NewPurchase = PurchaseDraft;

/**
 * Purchase requests. A component's request is opened by the server when the component is decided as «buy»;
 * the stages, contacts, quotes and decision matrix are changed through their own commands.
 */
@Injectable({ providedIn: 'root' })
export class PurchaseStore extends RemoteEntityStore<PurchaseRequest, PurchaseDraft> {
  protected readonly repository = inject(PurchaseRepository);
  private readonly files = inject(AttachmentStore);
  protected override readonly customFieldEntity = 'purchase' as const;

  readonly byNode = computed(() => {
    const map = new Map<EntityId, PurchaseRequest>();
    for (const request of this.all()) if (request.nodeId) map.set(request.nodeId, request);
    return map;
  });

  readonly sorted = computed(() => [...this.all()].sort((a, b) => b.number.localeCompare(a.number)));

  /** Goes up after every change, here or by someone else: the list reads its page and figures again. */
  readonly revision = signal(0);

  /** One page of list rows from the server. They are summaries, so they are not remembered. */
  search(filter: PurchaseListFilter, page: number, pageSize: number): Promise<PurchaseListPage> {
    return (this.repository as PurchaseRepository).search(filter, page, pageSize);
  }

  /** Reads the component's request. */
  async loadForNode(nodeId: EntityId): Promise<void> {
    this.remember(await (this.repository as PurchaseRepository).forNode(nodeId));
  }

  /** Something outside this store changed requests on the server: the open lists and figures are read again. */
  changedElsewhere(): void {
    this.revision.update((n) => n + 1);
  }

  async loadForProject(projectId: EntityId): Promise<void> {
    this.remember(await (this.repository as PurchaseRepository).forProject(projectId));
  }

  async loadAwaitingReceipt(): Promise<void> {
    this.remember(await (this.repository as PurchaseRepository).awaitingReceipt());
  }

  summary(): Promise<PurchaseSummary> {
    return (this.repository as PurchaseRepository).summary();
  }

  override async syncOne(id: EntityId, action: 'created' | 'updated' | 'deleted'): Promise<void> {
    await super.syncOne(id, action);
    this.revision.update((n) => n + 1);
  }

  protected override reportsChanged(): void {
    this.revision.update((n) => n + 1);
    super.reportsChanged();
  }

  /** A standalone or supply request; the server numbers it (PR-<year>-NNN). */
  create(data: NewPurchase): Promise<PurchaseRequest> {
    return this.add(data);
  }

  /** Planning fields only (title, quantity, unit, priority, warehouse, ETA of a request without awards); awards have their own commands. */
  update(id: EntityId, changes: Partial<Pick<PurchaseRequest, 'title' | 'quantity' | 'unit' | 'priority' | 'warehouseId' | 'eta'>>): void {
    this.edit(id, changes);
  }

  /** Closes or reopens a stage. The warehouse receipt also posts the stock on the server. */
  updateStage(
    id: EntityId,
    key: PurchaseStageKey,
    changes: Partial<Omit<PurchaseStage, 'key' | 'attachments' | 'skipped'>> & { done?: boolean },
    skip = false,
  ): void {
    this.command(
      id,
      (request) => ({ ...request, stages: request.stages.map((stage) => (stage.key === key ? { ...stage, ...changes, skipped: skip && !!changes.done } : stage)) }),
      (latest) => {
        const stage = latest.stages.find((s) => s.key === key)!;
        return this.repository.setStage(latest, key, {
          skip,
          done: changes.done ?? stage.done,
          date: changes.date !== undefined ? changes.date : stage.date,
          startDate: changes.startDate !== undefined ? changes.startDate : stage.startDate,
          note: changes.note !== undefined ? changes.note : stage.note,
        });
      },
    );
  }

  /** Reads the request in full and its stages' files (when its screen opens). */
  async refresh(id: EntityId): Promise<void> {
    try {
      const [full, all] = await Promise.all([this.repository.get(id), this.files.list({ type: 'purchase', id }).catch(() => undefined)]);
      const current = this.find(id);
      const withFiles: PurchaseRequest = {
        ...full,
        stages: full.stages.map((stage) => ({
          ...stage,
          // The files of a contact, quote or award (they have a subId) are shown with them, not with the stage.
          attachments: all ? all.filter((a) => a.stage === stage.key && !a.subId) : (current?.stages.find((s) => s.key === stage.key)?.attachments ?? []),
        })),
      };
      this.adopt(this.normalize(withFiles));
    } catch {
      // Deleted meanwhile: the next load puts the screen right.
    }
  }

  /** Uploads the picked files to the stage; they show once the server has them. */
  async addStageAttachments(id: EntityId, key: PurchaseStageKey, picked: readonly Attachment[]): Promise<number> {
    const saved = await this.files.upload({ type: 'purchase', id, subKey: key }, picked);
    if (saved.length) {
      this.patchLocal(id, (request) => ({
        ...request,
        stages: request.stages.map((stage) => (stage.key === key ? { ...stage, attachments: [...stage.attachments, ...saved] } : stage)),
      }));
    }
    return saved.length;
  }

  async removeStageAttachment(id: EntityId, key: PurchaseStageKey, attachmentId: EntityId): Promise<void> {
    const file = this.find(id)?.stages.find((s) => s.key === key)?.attachments.find((a) => a.id === attachmentId);
    if (file && (await this.files.remove(file))) {
      this.patchLocal(id, (request) => ({
        ...request,
        stages: request.stages.map((stage) => (stage.key === key ? { ...stage, attachments: stage.attachments.filter((a) => a.id !== attachmentId) } : stage)),
      }));
    }
  }

  protected override merge(saved: PurchaseRequest, current: PurchaseRequest | undefined): PurchaseRequest {
    if (!current) return saved;
    return { ...saved, stages: saved.stages.map((stage) => ({ ...stage, attachments: current.stages.find((s) => s.key === stage.key)?.attachments ?? [] })) };
  }

  /** Records the quote; the server also marks the supplier's RFQ contact as replied. */
  addQuote(id: EntityId, quote: Omit<SupplierQuote, 'id'>): void {
    this.command(id, null, (latest) => this.repository.addQuote(latest, quote));
  }

  updateQuote(id: EntityId, quoteId: EntityId, changes: Partial<Omit<SupplierQuote, 'id' | 'supplierId'>>): void {
    const quote = this.find(id)?.quotes.find((q) => q.id === quoteId);
    if (!quote) return;
    const { id: _id, ...rest } = quote;
    this.command(
      id,
      (request) => ({ ...request, quotes: request.quotes.map((q) => (q.id === quoteId ? { ...q, ...changes } : q)) }),
      (latest) => this.repository.updateQuote(latest, quoteId, { ...rest, ...changes }),
    );
  }

  removeQuote(id: EntityId, quoteId: EntityId): void {
    this.command(
      id,
      (request) => ({ ...request, quotes: request.quotes.filter((q) => q.id !== quoteId) }),
      (latest) => this.repository.removeQuote(latest, quoteId),
    );
  }

  /** Gives the request to these quotes, each with its quantity (the whole list; quotes left out lose their share). */
  setAwards(id: EntityId, awards: readonly AwardLine[]): void {
    this.command(id, null, (latest) => this.repository.setAwards(latest, awards));
  }

  /** The purchase order of one supplier; the first save gives its PO number. */
  setOrder(id: EntityId, awardId: EntityId, date: IsoDate, note: string): void {
    this.command(id, null, (latest) => this.repository.setOrder(latest, awardId, date, note));
  }

  setAwardEta(id: EntityId, awardId: EntityId, eta: IsoDate, revisedEta: IsoDate | null, reason: string): void {
    this.command(id, null, (latest) => this.repository.setAwardEta(latest, awardId, eta, revisedEta, reason));
  }

  setArrival(id: EntityId, awardId: EntityId, date: IsoDate | null, note: string): void {
    this.command(id, null, (latest) => this.repository.setArrival(latest, awardId, date, note));
  }

  setAwardQuality(id: EntityId, awardId: EntityId, result: QualityResult | null, date: IsoDate | null, note: string, correctiveAction: string): void {
    this.command(id, null, (latest) => this.repository.setAwardQuality(latest, awardId, result, date, note, correctiveAction));
  }

  /** Transfers one supplier's goods into the warehouse; the server posts the stock. */
  receiveAward(id: EntityId, awardId: EntityId, date: IsoDate | null): void {
    this.command(id, null, (latest) => this.repository.receiveAward(latest, awardId, date));
  }

  /** The bought components of a project, with the request each already has. */
  purchasableComponents(projectId: EntityId): Promise<PurchasableComponent[]> {
    return (this.repository as PurchaseRepository).purchasableComponents(projectId);
  }

  setQuality(id: EntityId, result: QualityResult | null, correctiveAction = ''): void {
    this.command(id, { qualityResult: result, correctiveAction }, (latest) => this.repository.setQuality(latest, result, correctiveAction));
  }

  addContact(id: EntityId, contact: Omit<SupplierContact, 'id' | 'rfqNumber'>): void {
    this.command(id, null, (latest) => this.repository.addContact(latest, contact));
  }

  updateContact(id: EntityId, contactId: EntityId, changes: Partial<Omit<SupplierContact, 'id' | 'rfqNumber'>>): void {
    const contact = this.find(id)?.contacts.find((c) => c.id === contactId);
    if (!contact) return;
    const { id: _id, ...rest } = contact;
    this.command(
      id,
      (request) => ({ ...request, contacts: request.contacts.map((c) => (c.id === contactId ? { ...c, ...changes } : c)) }),
      (latest) => this.repository.updateContact(latest, contactId, { ...rest, ...changes }),
    );
  }

  removeContact(id: EntityId, contactId: EntityId): void {
    this.command(
      id,
      (request) => ({ ...request, contacts: request.contacts.filter((c) => c.id !== contactId) }),
      (latest) => this.repository.removeContact(latest, contactId),
    );
  }

  setScore(id: EntityId, quoteId: EntityId, criterionId: EntityId, score: number): void {
    const value = Math.min(10, Math.max(0, Math.round(score) || 0));
    this.command(
      id,
      (request) => ({
        ...request,
        mcdm: { ...request.mcdm, scores: { ...request.mcdm.scores, [quoteId]: { ...request.mcdm.scores[quoteId], [criterionId]: value } } },
      }),
      (latest) => this.repository.setMcdm(latest, latest.mcdm),
    );
  }

  setCriteria(id: EntityId, criteria: readonly McdmCriterion[]): void {
    this.command(
      id,
      (request) => ({ ...request, mcdm: { ...request.mcdm, criteria } }),
      (latest) => this.repository.setMcdm(latest, latest.mcdm),
    );
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((request) => request.id === id);
  }

  /** The server removed or detached these components' requests together with them. */
  forgetNodes(nodeIds: readonly EntityId[]): void {
    const ids = new Set(nodeIds);
    this.state.update((items) => items.filter((request) => !request.nodeId || !ids.has(request.nodeId)));
  }

  private patchLocal(id: EntityId, change: (request: PurchaseRequest) => PurchaseRequest): void {
    const current = this.find(id);
    if (current) this.replaceLocal(id, change(current));
  }
}
