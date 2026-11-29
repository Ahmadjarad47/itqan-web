import { EntityId, IsoDate, PurchasePriority, QualityResult, Unit } from '../models';

/** The tabs of the supply-request screen. `pending` is everything not yet received. */
export type SupplySegment = 'all' | 'open' | 'awaiting' | 'late' | 'rejected' | 'received' | 'pending';

export type SupplySort = 'number' | 'eta' | 'priority' | 'stage';

/** What the server filters and orders the supply requests by. Empty text means no filter; a warehouse includes its sub-warehouses. */
export interface SupplyRequestFilter {
  readonly segment: SupplySegment;
  readonly q?: string;
  readonly warehouseId?: EntityId | '';
  readonly materialId?: EntityId | '';
  readonly sort?: SupplySort;
}

/** A supply request with the names the server sends along. `stagesDone` holds one flag per stage, in order. */
export interface SupplyRequestRow {
  readonly id: EntityId;
  readonly number: string;
  readonly title: string;
  readonly materialId: EntityId;
  readonly materialCode: string | null;
  readonly materialName: string | null;
  readonly warehouseId: EntityId | null;
  readonly warehouseName: string | null;
  readonly quantity: number;
  readonly unit: Unit;
  readonly priority: PurchasePriority;
  readonly supplierId: EntityId | null;
  readonly supplierName: string | null;
  readonly unitPrice: number | null;
  readonly eta: IsoDate | null;
  readonly qualityResult: QualityResult | null;
  readonly stagesDone: readonly boolean[];
  readonly etaDelayDays: number;
  readonly createdAt: string;
}

/** Counted over every supply request, whatever the table is filtered by. */
export interface SupplyRequestCounts {
  readonly all: number;
  readonly open: number;
  readonly awaiting: number;
  readonly late: number;
  readonly rejected: number;
  readonly received: number;
  readonly pending: number;
  /** Unit price times quantity of the requests not yet received that have a price. */
  readonly pendingValue: number;
}

export interface SupplyRequestPage {
  readonly items: readonly SupplyRequestRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly counts: SupplyRequestCounts;
}

/** One page of the cards under their minimum. */
export interface SuggestionFilter {
  readonly q?: string;
  readonly hasOpenRequest?: boolean;
}
