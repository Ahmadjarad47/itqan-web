import { EntityId, Supplier } from '../models';

/** What the server searches the suppliers by. Empty text means no filter. */
export interface SupplierFilter {
  readonly q: string;
  readonly category: string;
}

/** One page of suppliers by name; `awarded` is how many purchase requests each of them was chosen for. */
export interface SupplierListPage {
  readonly items: readonly Supplier[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly awarded: ReadonlyMap<EntityId, number>;
}
