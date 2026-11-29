import { computed, inject, Injectable, signal } from '@angular/core';
import { MovementFilter, MovementGrouping } from '@domain/ports/stock-movements';
import { MaterialFilter, MaterialSummary } from '@domain/ports/repositories';
import { Attachment, EntityId, Material, StockMovement } from '@domain/models';
import {
  AdjustmentInput,
  IssueInput,
  MaterialDraft,
  MaterialRepository,
  ReceiptInput,
  StockMovementRepository,
  StockPosted,
  TransferInput,
} from '@domain/ports/repositories';
import { AttachmentStore } from './attachment.store';
import { RemoteEntityStore } from './entity-store';

export type { AdjustmentInput, IssueInput, ReceiptInput, TransferInput };
export type NewMaterial = MaterialDraft;

/** Warehouse a bought part goes to when its purchase request names none (seed warehouse code). */
export const DEFAULT_PURCHASED_WAREHOUSE = 'wh-purchased';

/** Product cards and their stock per warehouse/shelf. Movements stay on the server, which owns the stock and the costs. */
@Injectable({ providedIn: 'root' })
export class InventoryStore extends RemoteEntityStore<Material, MaterialDraft> {
  protected readonly repository = inject(MaterialRepository);
  protected override readonly customFieldEntity = 'material' as const;
  private readonly movementRepository = inject(StockMovementRepository);
  private readonly files = inject(AttachmentStore);

  /**
   * Goes up whenever something the server's inventory reports read has changed (cards, movements, and, through the live
   * channel, requisitions and warehouses). Open report screens read their numbers again when it moves.
   */
  readonly revision = signal(0);

  changed(): void {
    this.revision.update((n) => n + 1);
  }

  readonly lowStock = computed(() => this.all().filter((m) => m.minStock > 0 && m.stock < m.minStock));
  readonly overStock = computed(() => this.all().filter((m) => m.maxStock > 0 && m.stock > m.maxStock));
  readonly consumables = computed(() => this.all().filter((m) => m.kind === 'consumable'));
  readonly rawMaterials = computed(() => this.all().filter((m) => m.kind === 'raw'));
  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code)));

  /** Movements are always read a page at a time: the ledger holds millions. */
  movementPage(filter: MovementFilter, page: number, pageSize: number) {
    return this.movementRepository.list(filter, page, pageSize);
  }

  movementGroups(filter: MovementFilter, by: MovementGrouping, page: number, pageSize: number) {
    return this.movementRepository.groups(filter, by, page, pageSize);
  }

  movementTotals(filter: MovementFilter) {
    return this.movementRepository.totals(filter);
  }

  /** One page of cards from the server; its rows are remembered. */
  async page(filter: MaterialFilter, page: number, pageSize: number) {
    const result = await this.repository.list(filter, page, pageSize);
    this.remember(result.items);
    return result;
  }

  cardSummary(): Promise<MaterialSummary> {
    return this.repository.summary();
  }

  /** Asks the server: the card holding a code need not be one this screen has read. */
  byCode(code: string): Promise<Material | undefined> {
    return this.repository.byCode(code);
  }

  suggestedCode(categoryId: EntityId | null, natureId: EntityId | null): Promise<string> {
    return this.repository.suggestedCode(categoryId, natureId);
  }

  /** Cards whose code contains the text (the server's search also reads names and notes, so its page is narrowed here). */
  async withCodeLike(text: string): Promise<Material[]> {
    const wanted = text.trim().toUpperCase();
    const found = await this.page({ q: wanted, categoryId: '', natureId: '', warehouseId: '', level: '', sort: 'code' }, 1, 50);
    return found.items.filter((m) => m.code.toUpperCase().includes(wanted));
  }

  /** Creates the card; the opening quantities become receipt movements on the server. */
  async create(data: NewMaterial): Promise<Material> {
    const material = await this.add(data);
    this.changed();
    if (data.specFiles.some((f) => f.file)) await this.addSpecFiles(material.id, data.specFiles);
    return material;
  }

  /** The unit cost comes from the movement history; editing it here is a what-if on screen only (costing simulation). */
  update(id: EntityId, changes: Partial<Omit<Material, 'id' | 'stock' | 'locations' | 'version'>>): void {
    const { unitCost, ...saved } = changes;
    if (unitCost !== undefined) {
      const current = this.find(id);
      if (current) this.replaceLocal(id, { ...current, unitCost });
    }
    if (Object.keys(saved).length) this.edit(id, saved);
  }

  /** Reads the card's specification files (when its screen opens). */
  async loadFiles(id: EntityId): Promise<void> {
    const specFiles = await this.files.list({ type: 'material', id }).catch(() => undefined);
    if (specFiles) this.patchLocal(id, (m) => ({ ...m, specFiles }));
  }

  async addSpecFiles(id: EntityId, picked: readonly Attachment[]): Promise<number> {
    const saved = await this.files.upload({ type: 'material', id }, picked);
    if (saved.length) this.patchLocal(id, (m) => ({ ...m, specFiles: [...m.specFiles, ...saved] }));
    return saved.length;
  }

  async removeSpecFile(id: EntityId, fileId: EntityId): Promise<void> {
    const file = this.find(id)?.specFiles.find((f) => f.id === fileId);
    if (file && (await this.files.remove(file))) this.patchLocal(id, (m) => ({ ...m, specFiles: m.specFiles.filter((f) => f.id !== fileId) }));
  }

  /** Also the point where a saved card (or one another person saved) arrives: the reports read its limits, unit and method. */
  protected override merge(saved: Material, current: Material | undefined): Material {
    this.changed();
    return current ? { ...saved, specFiles: current.specFiles } : saved;
  }

  /** Designates an empty storage place for the item. */
  addLocation(id: EntityId, warehouseId: EntityId, shelfId: EntityId | null): void {
    this.command(
      id,
      (m) =>
        m.locations.some((l) => l.warehouseId === warehouseId && l.shelfId === shelfId)
          ? m
          : { ...m, locations: [...m.locations, { warehouseId, shelfId, quantity: 0 }] },
      (latest) => this.repository.addLocation(latest, warehouseId, shelfId),
    );
  }

  removeEmptyLocation(id: EntityId, warehouseId: EntityId, shelfId: EntityId | null): void {
    this.command(
      id,
      (m) => ({ ...m, locations: m.locations.filter((l) => !(l.warehouseId === warehouseId && l.shelfId === shelfId && l.quantity === 0)) }),
      (latest) => this.repository.removeLocation(latest, warehouseId, shelfId),
    );
  }

  /** Incoming quantity (تسجيل الوارد); the server refreshes the unit cost with the item's method. */
  async receive(input: ReceiptInput): Promise<StockMovement | undefined> {
    const movement = await this.post(input.materialId, () => this.movementRepository.receive({ ...input, quantity: Math.abs(input.quantity) }));
    if (movement && input.attachments?.length) await this.files.upload({ type: 'stock-movement', id: movement.id }, input.attachments);
    return movement;
  }

  /** Outgoing quantity (صرف، إتلاف، استهلاك); the cost is taken from the history. */
  async issue(input: IssueInput): Promise<StockMovement | undefined> {
    return this.post(input.materialId, () => this.movementRepository.issue({ ...input, quantity: Math.abs(input.quantity) }));
  }

  /** Moves stock between two locations (مناقلة بين المستودعات). */
  async transfer(input: TransferInput): Promise<boolean> {
    return !!(await this.post(input.materialId, () => this.movementRepository.transfer({ ...input, quantity: Math.abs(input.quantity) })));
  }

  /** Records a stock count (تسوية جرد): the server posts the difference between the counted and the system quantity at the place. */
  async adjust(input: AdjustmentInput): Promise<boolean> {
    return !!(await this.post(input.materialId, () => this.movementRepository.adjust({ ...input, countedQuantity: Math.abs(input.countedQuantity) })));
  }

  /** Reads one card again (its stock, locations, cost and version) after something outside it changed the stock. */
  async refresh(id: EntityId): Promise<void> {
    await this.settled();
    this.replaceLocal(id, this.normalize(await this.repository.get(id)));
    this.changed();
  }

  /** Reads the cards again (a purchase receipt, a requisition issue or a finished operation moved stock). */
  async reload(): Promise<void> {
    await this.load();
  }

  private async post(materialId: EntityId, call: () => Promise<StockPosted>): Promise<StockMovement | undefined> {
    try {
      const posted = await call();
      await this.refresh(posted.materialId);
      return posted.movements[0];
    } catch (error) {
      await this.recover(error, [materialId]);
      return undefined;
    }
  }

  private patchLocal(id: EntityId, change: (material: Material) => Material): void {
    const current = this.find(id);
    if (current) this.replaceLocal(id, change(current));
  }
}
