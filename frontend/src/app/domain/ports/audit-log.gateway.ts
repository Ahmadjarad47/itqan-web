import { AuditFilter, AuditLogPage } from '../models/audit-log';

/** Port to the server's audit log (admin.audit): every insert, update and delete, newest first. */
export abstract class AuditLogGateway {
  abstract search(filter: AuditFilter, page: number, pageSize: number): Promise<AuditLogPage>;
}
