import { IsoDate, IsoDateTime } from './common';

export type AuditAction = 'insert' | 'update' | 'delete';

/** Column values of a record as the audit log keeps them (camelCase names). */
export type AuditValues = Readonly<Record<string, unknown>>;

/** One change to one record: who, when, and the values before and after (an update keeps only the changed columns). */
export interface AuditEntry {
  readonly id: string;
  readonly at: IsoDateTime;
  /** Table of the record, schema qualified (e.g. `people.employees`). */
  readonly entity: string;
  readonly entityId: string;
  readonly action: AuditAction;
  /** Null for a change the system made by itself. */
  readonly user: { readonly id: string; readonly name: string } | null;
  /** The record's name, code or title as it was then (the server looks back when this row does not hold it); may be empty. */
  readonly recordName: string;
  readonly before: AuditValues | null;
  readonly after: AuditValues | null;
}

/** What the audit log screen filters by. Empty text means no filter; dates are whole local days. */
export interface AuditFilter {
  readonly entity: string;
  readonly action: '' | AuditAction;
  readonly userId: string;
  readonly entityId: string;
  readonly from: IsoDate | '';
  readonly to: IsoDate | '';
}

export interface AuditLogPage {
  readonly items: readonly AuditEntry[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}
