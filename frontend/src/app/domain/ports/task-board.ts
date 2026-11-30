import { EntityId, IsoDate, TaskStatus, WorkTask } from '../models';

/** The tabs of the manager's board. `all` is every task that is not archived. */
export type TaskTab = 'all' | TaskStatus | 'archived';

/** Counted by the server: the active tasks per status, the overdue ones and the archive's size. */
export interface TaskCounts {
  readonly all: number;
  readonly sent: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly active: number;
  readonly completed: number;
  readonly overdue: number;
  readonly archived: number;
}

export interface TaskPage {
  readonly items: readonly WorkTask[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface ManagedTaskPage extends TaskPage {
  readonly counts: TaskCounts;
}

/** Every task of one department, the archived ones too. `progress` is the average over them. */
export interface DepartmentTaskReport {
  readonly departmentId: EntityId;
  readonly departmentName: string;
  readonly total: number;
  readonly active: number;
  readonly completed: number;
  readonly completedQuantity: number;
  readonly qualityIssues: number;
  readonly progress: number;
}

/** Open tasks on a component and every component below it. */
export interface NodeTaskCount {
  readonly nodeId: EntityId;
  readonly open: number;
}

/** One task listed under a component of the product tree. */
export interface NodeTaskRow {
  readonly id: EntityId;
  readonly number: string;
  readonly title: string;
  readonly nodeId: EntityId;
  readonly assigneeName: string;
  readonly startDate: IsoDate;
  readonly endDate: IsoDate;
  readonly status: TaskStatus;
  readonly progress: number;
  readonly overdue: boolean;
}

export interface NodeTaskPage {
  readonly items: readonly NodeTaskRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}
