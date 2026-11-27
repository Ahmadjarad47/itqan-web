import { Entity, EntityId } from './common';

export interface Department extends Entity {
  readonly name: string;
  readonly icon: string;
}

export interface Employee extends Entity {
  readonly name: string;
  readonly title: string;
  readonly departmentId: EntityId;
  readonly roleId: EntityId;
  readonly email: string;
  readonly active: boolean;
  /** True after an administrator reset the password, until the employee picks their own. */
  readonly mustChangePassword?: boolean;
}
