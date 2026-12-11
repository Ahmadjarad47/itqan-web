import { EntityId, IsoDate, OperationLocation, QcStatus, SerialUnitStatus, Discipline } from '../models';

/** How many serial units of a model are in each status (GET hierarchy). */
export interface HierarchyUnitCounts {
  readonly total: number;
  readonly planned: number;
  readonly inProduction: number;
  readonly testing: number;
  readonly delivered: number;
}

export interface HierarchyModel {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly units: HierarchyUnitCounts;
}

export interface HierarchyProject {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly status: string;
  readonly models: readonly HierarchyModel[];
}

export interface HierarchyProgram {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly projects: readonly HierarchyProject[];
}

/** The whole portfolio tree: company → programs → projects → models, plus the projects under no program. */
export interface HierarchyReport {
  readonly company: { readonly code: string; readonly name: string };
  readonly programs: readonly HierarchyProgram[];
  readonly unassignedProjects: readonly HierarchyProject[];
}

/** Statuses a unit count can be read by (same keys as {@link SerialUnitStatus}). */
export const UNIT_COUNT_KEYS: Record<SerialUnitStatus, keyof HierarchyUnitCounts> = {
  planned: 'planned',
  'in-production': 'inProduction',
  testing: 'testing',
  delivered: 'delivered',
};

/** One Gantt bar: an operation with its component and project (GET production/schedule). */
export interface ScheduleItem {
  readonly operationId: EntityId;
  readonly nodeId: EntityId;
  readonly nodeLevel: number;
  readonly nodeCode: string;
  readonly nodeName: string;
  readonly projectId: EntityId;
  readonly projectCode: string;
  readonly sequence: number;
  readonly name: string;
  readonly location: OperationLocation;
  /** Workstation (internal), department (company) or subcontractor (external). */
  readonly executor: string;
  readonly workstationId: EntityId | null;
  readonly earliestStart: IsoDate;
  readonly latestFinish: IsoDate;
  readonly progressPercent: number;
  readonly completed: boolean;
  readonly late: boolean;
  readonly qcStatus: QcStatus;
}

export interface ScheduleQuery {
  readonly projectId?: EntityId | null;
  readonly from?: IsoDate | null;
  readonly to?: IsoDate | null;
}

export type PoolState = 'unplanned' | 'running' | 'late' | 'done';

/** How many make components are in each state (the filter chips). It follows the project filter, not the state filter. */
export interface PoolCounts {
  readonly all: number;
  readonly unplanned: number;
  readonly running: number;
  readonly late: number;
  readonly done: number;
}

/** One make component with its route's size, window, progress and state (GET production/pool). */
export interface PoolItem {
  readonly nodeId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly projectId: EntityId;
  readonly projectCode: string;
  readonly level: number;
  readonly operationCount: number;
  readonly plannedHours: number;
  readonly externalOperations: number;
  readonly start: IsoDate | null;
  readonly end: IsoDate | null;
  readonly progress: number;
  readonly state: PoolState;
  readonly lotSize: number;
  readonly discipline: Discipline;
  /** What the component's own operations cost per unit. */
  readonly operationCost: number | null; // null without costing.view
}

/** Over every make component of the project filter. */
export interface PoolTotals {
  readonly components: number;
  readonly operations: number;
  readonly plannedHours: number;
  readonly externalOperations: number;
}

/** One page of the pool. `total` counts what matches the project and state filters, on every page together. */
export interface PoolReport {
  readonly counts: PoolCounts;
  readonly items: readonly PoolItem[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totals: PoolTotals;
}

export interface PoolQuery {
  readonly projectId?: EntityId | null;
  readonly state?: PoolState | null;
  readonly page?: number;
  readonly pageSize?: number;
}

/** Port to the server's read models for the organisation chart, the Gantt chart and the make pool. */
export abstract class ProductionReportsGateway {
  abstract hierarchy(): Promise<HierarchyReport>;
  abstract schedule(query: ScheduleQuery): Promise<readonly ScheduleItem[]>;
  abstract pool(query: PoolQuery): Promise<PoolReport>;
}
