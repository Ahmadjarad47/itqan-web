import { Employee, EntityId } from '../models';

/** What the server searches the users by (`q` matches name, title or email). Empty text means no filter. */
export interface EmployeeFilter {
  readonly q: string;
  readonly roleId: EntityId;
  readonly departmentId: EntityId;
  readonly status: '' | 'active' | 'inactive';
}

/** One page of users by name. */
export interface EmployeeListPage {
  readonly items: readonly Employee[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}
