import { EntityId, IsoDate, ReceiptSource, StockMovement, StockMovementType, Unit } from '../models';

/** What the server filters the movements by. Empty text means no filter; a warehouse includes its sub-warehouses. */
export interface MovementFilter {
  readonly materialId?: EntityId | '';
  readonly warehouseId?: EntityId | '';
  readonly type?: StockMovementType | '';
  /** In or out, transfers left out. */
  readonly direction?: 'in' | 'out' | '';
  readonly source?: ReceiptSource | '';
  readonly supplierId?: EntityId | '';
  /** Exactly this document number. */
  readonly documentNo?: string;
  readonly movementId?: EntityId | '';
  readonly from?: string;
  readonly to?: string;
  /** Card code or name, document number or reference. */
  readonly q?: string;
}

/** A movement with the names the server sends along, so showing it needs no other list. */
export interface MovementRow {
  readonly movement: StockMovement;
  readonly materialCode: string;
  readonly materialName: string;
  readonly unit: Unit;
  readonly warehouseName: string;
  readonly shelfCode: string | null;
}

export type MovementGrouping = 'item' | 'day' | 'type' | 'document';

/** The matching movements of one card, day, type or receipt document, added up by the server. */
export interface MovementGroup {
  readonly materialId: EntityId | null;
  readonly materialCode: string | null;
  readonly materialName: string | null;
  readonly date: IsoDate | null;
  readonly type: StockMovementType | null;
  readonly documentNo: string | null;
  readonly source: ReceiptSource | null;
  readonly supplierId: EntityId | null;
  /** Set for a movement without a document, which is a group of its own. */
  readonly movementId: EntityId | null;
  readonly count: number;
  readonly inQuantity: number;
  readonly outQuantity: number;
  readonly value: number;
}

export interface MovementTotals {
  readonly inCount: number;
  readonly inValue: number;
  readonly outCount: number;
  readonly outValue: number;
}

export interface MovementPage<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}
