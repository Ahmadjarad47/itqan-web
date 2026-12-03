import { EntityId, IsoDate, OperationLocation, SourcingDecision, TaskStatus, Unit } from '../models';

/** The periods the analytics dashboard can cover, in days. */
export type AnalyticsRange = 7 | 30 | 90;
export const ANALYTICS_RANGES: readonly AnalyticsRange[] = [7, 30, 90];

/** A figure per bucket of the period (oldest first), its total, and the total of the same length of time right before it. */
export interface Trend {
  readonly series: readonly number[];
  readonly previous: number;
  readonly total: number;
}

export type KpiKey =
  | 'projects.active'
  | 'purchases.open'
  | 'purchases.late'
  | 'purchases.opened'
  | 'purchases.received'
  | 'purchases.spend'
  | 'operations.running'
  | 'operations.late'
  | 'operations.completed'
  | 'tasks.active'
  | 'tasks.overdue'
  | 'tasks.created'
  | 'tasks.completed'
  | 'stock.value'
  | 'stock.low';

/** A headline figure. A flow has the previous period and a series; a snapshot has neither. */
export interface Kpi {
  readonly key: KpiKey;
  readonly value: number;
  readonly previous: number | null;
  /** Null when there is nothing to compare with. */
  readonly deltaPercent: number | null;
  readonly series: readonly number[];
}

export interface LatePurchase {
  readonly id: EntityId;
  readonly number: string;
  readonly title: string;
  readonly supplier: string | null;
  readonly eta: IsoDate;
  readonly daysLate: number;
}

export interface OverdueTask {
  readonly id: EntityId;
  readonly number: string;
  readonly title: string;
  readonly status: TaskStatus;
  readonly endDate: IsoDate;
  readonly daysLate: number;
}

/**
 * The analytics dashboard. Series cover `from`..`to` in buckets of `bucketDays`. A section is null when the signed-in employee
 * may not see it, so a zero always means zero. `purchases.spend` is null without the costing permission.
 */
export interface DashboardAnalytics {
  readonly range: AnalyticsRange;
  readonly bucketDays: number;
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly generatedAt: string;
  readonly kpis: readonly Kpi[];
  /** `byStatus` in the order planning, active, on-hold, completed. */
  readonly projects: { readonly total: number; readonly active: number; readonly byStatus: readonly number[] } | null;
  readonly components: { readonly total: number; readonly make: number; readonly buy: number; readonly undecided: number } | null;
  readonly purchases: {
    readonly open: number;
    readonly late: number;
    readonly opened: Trend;
    readonly received: Trend;
    /** Requests by their first open stage, one entry per stage and a last one for the completed. */
    readonly stages: readonly number[];
    readonly mostLate: readonly LatePurchase[];
    readonly spend: Trend | null;
  } | null;
  readonly operations: {
    readonly running: number;
    readonly late: number;
    /** Unfinished operations in the order internal, company, external. */
    readonly byLocation: readonly number[];
    readonly completed: Trend;
    readonly upcoming: readonly UpcomingOperation[];
    readonly mostLate: readonly UpcomingOperation[];
  } | null;
  readonly tasks: {
    /** Current tasks in the order sent, accepted, rejected, active, completed. */
    readonly byStatus: readonly number[];
    readonly overdue: number;
    readonly created: Trend;
    readonly completed: Trend;
    readonly mostOverdue: readonly OverdueTask[];
  } | null;
  readonly stock: { readonly materials: number; readonly value: number; readonly empty: number; readonly low: number } | null;
}

export interface UpcomingOperation {
  readonly operationId: EntityId;
  readonly nodeId: EntityId;
  readonly nodeName: string;
  readonly sequence: number;
  readonly name: string;
  readonly location: OperationLocation;
  readonly earliestStart: IsoDate;
  readonly latestFinish: IsoDate;
  readonly progressPercent: number;
  readonly late: boolean;
}

export type NotificationKind =
  | 'task-new'
  | 'chat-mine'
  | 'chat-managed'
  | 'task-rejected'
  | 'purchase-quality'
  | 'purchase-late'
  | 'operation-late'
  | 'stock-low';

export interface ServerNotification {
  readonly kind: NotificationKind;
  readonly id: EntityId;
  readonly targetId: EntityId;
  readonly title: string;
  readonly text: string;
}

/** `total` counts every alert; `items` holds only the first of each kind. */
export interface NotificationList {
  readonly total: number;
  readonly items: readonly ServerNotification[];
}

export interface RouteStepCosting {
  readonly operationId: EntityId;
  readonly progress: number;
  readonly labour: number | null;
  readonly consumables: number | null;
  readonly subcontract: number | null;
  readonly unitCost: number | null;
}

/** One component. Money is null when the signed-in employee may not see costs. */
export interface NodeCosting {
  readonly nodeId: EntityId;
  readonly parentId: EntityId | null;
  readonly code: string;
  readonly name: string;
  readonly level: number;
  readonly quantity: number;
  readonly lotSize: number;
  readonly decision: SourcingDecision | null;
  readonly purchaseUnitPrice: number | null;
  readonly progress: number;
  readonly ownMaterial: number | null;
  readonly childrenCost: number | null;
  readonly operationCost: number | null;
  readonly unitCost: number | null;
  readonly extendedCost: number | null;
  /** 0–1: the component's part of the end product's cost. */
  readonly share: number | null;
  readonly operations: readonly RouteStepCosting[];
}

export interface CostingMaterial {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly unit: Unit;
  readonly unitCost: number | null;
}

export interface ProjectCosting {
  readonly projectId: EntityId;
  readonly productionQuantity: number;
  readonly unitCost: number | null;
  readonly orderCost: number | null;
  readonly materialCost: number | null;
  readonly processCost: number | null;
  /** The whole tree, depth first. */
  readonly nodes: readonly NodeCosting[];
  readonly materials: readonly CostingMaterial[];
  /** Bought components with no purchase price: they count as zero, so the cost is incomplete. */
  readonly missingPrices: readonly EntityId[];
}

export interface MaterialPrice {
  readonly materialId: EntityId;
  readonly unitCost: number;
}

/** Port to the figures the server computes over everything stored. */
export abstract class OverviewGateway {
  abstract analytics(range: AnalyticsRange): Promise<DashboardAnalytics>;
  abstract notifications(): Promise<NotificationList>;
  abstract costing(projectId: EntityId): Promise<ProjectCosting>;
  /** The same calculation with other material prices; nothing is saved. */
  abstract simulate(projectId: EntityId, prices: readonly MaterialPrice[]): Promise<ProjectCosting>;
}
