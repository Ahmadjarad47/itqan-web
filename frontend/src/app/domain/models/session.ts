import { Permission } from './rbac';

/** The signed-in employee as the server describes them (`GET /me`). */
export interface Me {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly email: string;
  readonly department: { readonly id: string; readonly name: string } | null;
  readonly role: { readonly id: string; readonly name: string; readonly color: string; readonly isAdministrator: boolean };
  readonly permissions: readonly Permission[];
  readonly mustChangePassword: boolean;
}
