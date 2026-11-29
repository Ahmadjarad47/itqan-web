import { EntityId, Requisition, RequisitionStatus } from '../models';
import { RequisitionCounts } from './repositories';

export type RequisitionSort = 'due' | 'request' | 'status' | 'number';

/** What the server filters and orders the requisition board by. Empty text means no filter. */
export interface RequisitionFilter {
  readonly status: RequisitionStatus | 'open' | '';
  readonly q?: string;
  readonly sort?: RequisitionSort;
}

/** A line's card as the server sends it along with the requisition. */
export interface RequisitionCard {
  readonly materialId: EntityId;
  readonly code: string;
  /** The card's stock over every place. */
  readonly stock: number;
}

export interface RequisitionRow {
  readonly requisition: Requisition;
  /** One per line, in the lines' order. */
  readonly cards: readonly RequisitionCard[];
}

export interface RequisitionPage {
  readonly items: readonly RequisitionRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  /** Over every requisition, whatever the board is filtered by. */
  readonly counts: RequisitionCounts;
}
