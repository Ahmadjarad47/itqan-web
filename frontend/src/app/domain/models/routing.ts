import { HasCustomFields } from './custom-field';
import { Entity, EntityId, IsoDate } from './common';

/** The hourly cost of a machine from a date on (spec 12, L2, L3). */
export interface WorkstationRate {
  readonly id: EntityId;
  readonly rate: number;
  readonly effectiveFrom: IsoDate;
  /** The price of today. A price still ahead can be removed. */
  readonly inForce: boolean;
}

/**
 * An operation usually done on a station (part 21): its own row in the station operations table, offered as a checkbox when a route is built
 * from the station's line. A route copies it, so changing or deleting it never changes a route.
 */
export interface StationOperation extends Entity {
  readonly workstationId: EntityId;
  /** Shown with the row; read from the server. */
  readonly workstationCode: string;
  readonly workstationName: string;
  /** Its place in the station's list, from 1. */
  readonly order: number;
  readonly name: string;
  readonly setupMinutes: number;
  readonly runMinutesPerUnit: number;
}

export type StationOperationDraft = Pick<StationOperation, 'workstationId' | 'name' | 'setupMinutes' | 'runMinutesPerUnit'>;

/** A station of a line, with its price today and its operations in order (part 21), to build a route from. */
export interface LineStation {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly hourlyRate: number;
  readonly operations: readonly StationOperation[];
}

/** A station kept in the pick and its ticked operations; none ticked adds one operation named after the station (part 21, S4). */
export interface LineStationPick {
  readonly workstationId: EntityId;
  readonly operationIds: readonly EntityId[];
}

export interface Workstation extends Entity {
  readonly code: string;
  readonly name: string;
  /** Its price today; the history is in `rates` (read with the single station). */
  readonly hourlyRate: number;
  /** Optional (2026-12-12): no longer chosen in the station dialog; older stations keep theirs. */
  readonly departmentId: EntityId | null;
  /** The production line it belongs to, or null. */
  readonly lineId: EntityId | null;
  readonly rates: readonly WorkstationRate[];
}

/** A production line (خط إنتاج), added by the user. */
export interface ProductionLine extends Entity {
  readonly code: string;
  readonly name: string;
  readonly workstationCount: number;
}

/** hourly: by time at the machine and worker prices · lump: one amount per unit that covers everything. */
export type OperationCostMode = 'hourly' | 'lump';

export const COST_MODE_LABELS: Record<OperationCostMode, string> = {
  hourly: 'بالساعة',
  lump: 'مبلغ مقطوع',
};

/** Consecutive operations at one outside party, priced together (spec 12, L10, L11). */
export interface OperationGroup extends Entity {
  readonly nodeId: EntityId;
  readonly unitCost: number;
  readonly operationIds: readonly EntityId[];
  readonly startDate: IsoDate;
  readonly finishDate: IsoDate;
}

/**
 * internal: in the company, on one of its stations (shown as «داخل الشركة») · external: subcontractor.
 * company: another department priced per unit; no longer offered for new choices, kept so older operations still show and save.
 */
export type OperationLocation = 'internal' | 'company' | 'external';

export interface LocationInfo {
  readonly label: string;
  readonly short: string;
  readonly icon: string;
  readonly hint: string;
}

export const OPERATION_LOCATIONS: Record<OperationLocation, LocationInfo> = {
  internal: { label: 'داخل الشركة', short: 'الشركة', icon: 'building', hint: 'تُنفذ على محطة / ماكينة داخل الشركة' },
  company: { label: 'قسم آخر (قديم)', short: 'قسم آخر', icon: 'layers', hint: 'عملية قديمة في قسم آخر من الشركة بتكلفة للوحدة — اختر «داخل الشركة» لربطها بمحطة' },
  external: { label: 'مقاول خارجي', short: 'خارجي', icon: 'external', hint: 'تُسلَّم القطعة لمقاول فرعي ويُتابع موعد استلامها' },
};

export const OPERATION_LOCATION_KEYS = Object.keys(OPERATION_LOCATIONS) as OperationLocation[];

/** The places a planner can choose for an operation. */
export const SELECTABLE_LOCATIONS: readonly OperationLocation[] = ['internal', 'external'];

/** The server knows components and other operations as inputs; raw materials belong to the component's materials or the operation's consumables. */
export type OperationInputKind = 'component' | 'operation';

export const INPUT_KIND_LABELS: Record<OperationInputKind, string> = {
  component: 'مكون',
  operation: 'مخرج عملية',
};

export interface OperationInput {
  readonly kind: OperationInputKind;
  readonly refId: EntityId;
  readonly quantity: number;
}

export interface ConsumableUsage {
  readonly materialId: EntityId;
  /** Quantity consumed per produced unit. */
  readonly quantity: number;
}

export type QcStatus = 'pending' | 'passed' | 'rejected';

export const QC_LABELS: Record<QcStatus, string> = {
  pending: 'بانتظار الفحص',
  passed: 'مقبول',
  rejected: 'مرفوض',
};

export type ProgressMode = 'percent' | 'quantity';

/** A new station: its first price comes with it, later prices are added to its history. */
export type WorkstationDraft = Pick<Workstation, 'code' | 'name' | 'departmentId' | 'lineId' | 'hourlyRate'>;

export type LineDraft = Pick<ProductionLine, 'code' | 'name'>;

export interface RoutingOperation extends Entity, HasCustomFields {
  readonly nodeId: EntityId;
  readonly sequence: number;
  readonly name: string;
  readonly description: string;
  readonly location: OperationLocation;
  readonly subcontractor: string;
  /** Cost per unit for subcontracted operations. */
  readonly externalUnitCost: number;
  readonly workstationId: EntityId | null;
  /** Executing department for operations done inside the company (outside the factory floor). */
  readonly departmentId: EntityId | null;
  /** Hourly labour rate for in-company operations (part 04 data; new ones use `externalUnitCost`). */
  readonly companyHourlyRate: number;
  /** Spec 12, L7: how a factory-floor operation is costed. */
  readonly costMode: OperationCostMode;
  /** Spec 12, L7b: the whole cost of one unit, when `costMode` is lump. */
  readonly lumpUnitCost: number;
  /** Spec 12, L4, L5: the machine's price recorded on this operation; a new station price never changes it. */
  readonly machineHourlyRate: number;
  readonly workerHourlyRate: number;
  /** Spec 12: the group this operation is priced in. */
  readonly groupId: EntityId | null;
  readonly inputs: readonly OperationInput[];
  readonly earliestStart: IsoDate;
  readonly latestFinish: IsoDate;
  readonly plannedHours: number;
  readonly actualHours: number;
  readonly setupMinutes: number;
  readonly runMinutesPerUnit: number;
  readonly consumables: readonly ConsumableUsage[];
  readonly instructions: string;
  readonly completed: boolean;
  readonly onTime: boolean;
  readonly actualFinish: IsoDate | null;
  readonly delayReason: string;
  readonly progressMode: ProgressMode;
  readonly progressPercent: number;
  readonly completedQuantity: number;
  readonly qcStatus: QcStatus;
  readonly qcNote: string;
  /** Sequence to return to when quality control rejects the output. */
  readonly reworkSequence: number | null;
  readonly consumablesPosted: boolean;
}
