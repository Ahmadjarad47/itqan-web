import { EntityId, Unit } from '../models';
import { StockLevel } from '../rules';

/** One card at one place of a warehouse. `level` compares the card's whole stock with its limits. */
export interface WarehouseStockRow {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly unit: Unit;
  readonly warehouseId: EntityId;
  readonly shelfId: EntityId | null;
  readonly quantity: number;
  readonly unitCost: number;
  readonly value: number;
  readonly level: StockLevel;
}

/** What the server filters a warehouse's stock by. Empty text means no filter. */
export interface WarehouseStockFilter {
  readonly includeChildren: boolean;
  readonly shelfId: string;
  readonly q: string;
}

/** One page of rows, and the value of every matching row on all pages. */
export interface WarehouseStockPage {
  readonly items: readonly WarehouseStockRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly stockValue: number;
}

/** How many cards have a balance on a shelf, and their quantity. */
export interface ShelfUsage {
  readonly shelfId: EntityId;
  readonly items: number;
  readonly quantity: number;
}
