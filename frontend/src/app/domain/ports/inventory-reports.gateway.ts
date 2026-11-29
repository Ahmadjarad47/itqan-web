import { SuggestionFilter, SupplyRequestFilter, SupplyRequestPage } from './supply-requests';
import { CostMethod, EntityId, IsoDate, IsoDateTime, ReceiptSource, StockMovementType, Unit } from '../models';
import { StockLevel } from '../rules';

/** The card columns every report row starts with. */
export interface ReportItem {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly unit: Unit;
}

/** `quantity` is in the chosen warehouse; `level` uses `stock`, the total (limits are per card). */
export interface CriticalItem {
  readonly item: ReportItem;
  readonly quantity: number;
  readonly stock: number;
  readonly minStock: number;
  readonly maxStock: number;
  readonly level: StockLevel;
}

/** A remaining batch that expires within the period; `days` is negative when already expired. */
export interface ExpiringLot {
  readonly item: ReportItem;
  readonly quantity: number;
  readonly expiryDate: IsoDate;
  readonly days: number;
  readonly reference: string;
}

export interface MovingItem {
  readonly item: ReportItem;
  readonly inQuantity: number;
  readonly outQuantity: number;
  readonly count: number;
}

/** `lastOut` is null when the card never went out; idle days then count from its creation. */
export interface StagnantItem {
  readonly item: ReportItem;
  readonly quantity: number;
  readonly value: number;
  readonly lastOut: IsoDate | null;
  readonly idleDays: number;
}

export interface DashboardTotals {
  readonly materials: number;
  readonly stockValue: number;
  readonly empty: number;
  readonly low: number;
  readonly over: number;
  readonly expiringLots: number;
  readonly openRequisitions: number;
  readonly overdueRequisitions: number;
  /** Cards with a balance. */
  readonly inStock: number;
  /** Supply requests that passed quality control and are not received yet. */
  readonly awaitingReceipt: number;
}

/** How many alerts there are of each tone, over all of them. */
export interface AlertCounts {
  readonly danger: number;
  readonly warning: number;
  readonly info: number;
}

/** One warehouse with its sub-warehouses: cards on hand, quantity and value, and movements in the last 30 days. */
export interface WarehouseSummary {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly items: number;
  readonly quantity: number;
  readonly value: number;
  readonly inCount: number;
  readonly outCount: number;
  readonly inQuantity: number;
  readonly outQuantity: number;
}

export type AlertKind = 'stock-empty' | 'stock-low' | 'stock-over' | 'expired' | 'expiring' | 'requisition-overdue';
export type AlertTone = 'danger' | 'warning' | 'info';

export interface InventoryAlert {
  readonly kind: AlertKind;
  readonly tone: AlertTone;
  readonly title: string;
  readonly text: string;
  readonly materialId: EntityId | null;
  readonly requisitionId: EntityId | null;
}

export interface InventoryDashboard {
  readonly totals: DashboardTotals;
  readonly warehouses: readonly WarehouseSummary[];
  /** Only the first alerts of each kind; `alertCounts` covers them all. */
  readonly alerts: readonly InventoryAlert[];
  readonly alertCounts: AlertCounts;
}

/** A low or empty card with the quantity that refills it; `openRequestId` is set when a supply request is already open for it. */
export interface SupplySuggestion {
  readonly item: ReportItem;
  readonly stock: number;
  readonly minStock: number;
  readonly maxStock: number;
  readonly level: StockLevel;
  readonly suggestedQuantity: number;
  readonly openRequestId: EntityId | null;
  readonly openRequestNumber: string | null;
}

/** One movement with the balance after it. */
export interface LedgerRow {
  readonly movementId: EntityId;
  readonly type: StockMovementType;
  readonly date: IsoDate;
  readonly at: IsoDateTime;
  readonly warehouseId: EntityId;
  readonly warehouseName: string;
  readonly shelfId: EntityId | null;
  readonly shelfCode: string | null;
  /** Signed quantity. */
  readonly quantity: number;
  /** Purchase price (incoming), selling price or cost (outgoing). */
  readonly unitPrice: number | null;
  readonly amount: number | null;
  /** Cost charged to an outgoing quantity. */
  readonly issuedCost: number | null;
  readonly balanceQuantity: number;
  readonly averageCost: number;
  readonly balanceValue: number;
  readonly source: ReceiptSource | null;
  readonly documentNo: string;
  readonly reference: string;
  readonly transferId: EntityId | null;
}

/** A received batch still on hand, oldest first. */
export interface LedgerLot {
  readonly date: IsoDate;
  readonly quantity: number;
  readonly unitCost: number;
  readonly expiryDate: IsoDate | null;
  readonly reference: string;
}

/** The card's valuation ledger as the server computes it. Rows run oldest first. */
export interface MaterialLedger {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly costMethod: CostMethod;
  readonly quantity: number;
  readonly value: number;
  /** Cost of the next unit according to the card's method. */
  readonly unitCost: number;
  readonly averageCost: number;
  readonly rows: readonly LedgerRow[];
  readonly lots: readonly LedgerLot[];
}

/** What a card's history is narrowed to. `incoming` keeps the quantities that entered the stock. */
export interface HistoryFilter {
  readonly type: StockMovementType | '';
  readonly incoming: boolean;
}

export interface LedgerPage {
  readonly items: readonly LedgerRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface SuggestionPage {
  readonly items: readonly SupplySuggestion[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

/** `score` in [0, 1]: 1 when the name contains the text. */
export interface SimilarMaterial {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly score: number;
}

/** Port to the server's inventory reports: the numbers are computed there, once. `warehouseId` narrows a report to a warehouse and its sub-warehouses. */
export abstract class InventoryReportsGateway {
  abstract dashboard(): Promise<InventoryDashboard>;
  abstract critical(warehouseId: EntityId | null): Promise<CriticalItem[]>;
  abstract expiring(warehouseId: EntityId | null, days: number): Promise<ExpiringLot[]>;
  abstract moving(warehouseId: EntityId | null, days: number, limit: number): Promise<MovingItem[]>;
  abstract stagnant(warehouseId: EntityId | null, days: number): Promise<StagnantItem[]>;
  abstract supplySuggestions(filter: SuggestionFilter, page: number, pageSize: number): Promise<SuggestionPage>;
  abstract supplyRequests(filter: SupplyRequestFilter, page: number, pageSize: number): Promise<SupplyRequestPage>;
  abstract ledger(materialId: EntityId): Promise<MaterialLedger>;
  /** One page of the ledger's rows, newest first. */
  abstract history(materialId: EntityId, filter: HistoryFilter, page: number, pageSize: number): Promise<LedgerPage>;
  abstract similar(text: string): Promise<SimilarMaterial[]>;
}
