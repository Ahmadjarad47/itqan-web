import { EntityId, IsoDate, PurchasePriority, QualityResult, Unit } from '../models';

/** The tabs of the purchase list. `standalone` is every request that belongs to no project. */
export type PurchaseSegment = 'all' | 'quotes' | 'incoming' | 'delayed' | 'completed' | 'standalone';

/** What the server filters the purchase requests by. Empty text means no filter. */
export interface PurchaseListFilter {
  readonly segment: PurchaseSegment;
  readonly q: string;
  readonly projectId: EntityId | '';
  /** The chosen supplier, or one that only quoted. */
  readonly involving: EntityId | '';
  /** The chosen supplier only. */
  readonly awardedTo: EntityId | '';
}

/** One row of the list with the codes and names the server sends along. `stagesDone` holds one flag per stage, in order. */
export interface PurchaseRow {
  readonly id: EntityId;
  readonly number: string;
  readonly title: string;
  readonly projectId: EntityId | null;
  readonly projectCode: string | null;
  readonly nodeCode: string | null;
  readonly quantity: number;
  readonly unit: Unit;
  readonly priority: PurchasePriority;
  readonly supplierName: string | null;
  readonly eta: IsoDate | null;
  readonly qualityResult: QualityResult | null;
  readonly stagesDone: readonly boolean[];
  readonly researchDays: number | null;
  readonly status: string;
  readonly progress: number;
  readonly completed: boolean;
  readonly etaDelayDays: number;
}

export interface PurchaseListPage {
  readonly items: readonly PurchaseRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

/** Counted by the server over every purchase request. */
export interface PurchaseSummary {
  readonly all: number;
  readonly open: number;
  readonly awaitingQuotes: number;
  readonly incoming: number;
  readonly late: number;
  readonly completed: number;
  readonly withoutProject: number;
  readonly committedValue: number;
}
