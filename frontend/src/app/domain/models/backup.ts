import { IsoDateTime } from './common';

export type BackupKind = 'manual' | 'before-restore' | 'scheduled';
export type BackupStatus = 'running' | 'ready' | 'failed';

/** One backup archive kept on the server (its manifest). */
export interface Backup {
  readonly id: string;
  /** The archive's name (`erp101-yyyyMMdd-HHmmss`); typed back to confirm a restore. */
  readonly name: string;
  readonly kind: BackupKind;
  readonly status: BackupStatus;
  readonly createdAt: IsoDateTime;
  readonly finishedAt: IsoDateTime | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly databaseBytes: number;
  readonly fileCount: number;
  readonly fileBytes: number;
  readonly totalBytes: number;
  readonly error: string | null;
}

/** The operation holding the system's single backup/restore slot. */
export interface BackupBusy {
  readonly operation: string;
  readonly backupId: string | null;
  readonly startedAt: IsoDateTime;
}

export interface BackupList {
  readonly items: readonly Backup[];
  readonly freeBytes: number;
  readonly busy: BackupBusy | null;
}

/** A one-time download address, valid for a minute. */
export interface BackupDownloadLink {
  readonly url: string;
  readonly expiresAt: IsoDateTime;
}

/** What the anonymous maintenance endpoint says (a restore puts the whole system in maintenance). */
export interface MaintenanceStatus {
  readonly active: boolean;
  readonly operation: string | null;
  readonly startedAt: IsoDateTime | null;
  /** Present once the operation has ended: how it went. */
  readonly outcome: MaintenanceOutcome | null;
}

/** How the last restore ended (kept by the server for a day). */
export interface MaintenanceOutcome {
  readonly success: boolean;
  readonly message: string;
  /** The before-restore backup of that restore: tells this restore's end from an earlier one's. */
  readonly safetyBackupId: string | null;
}
