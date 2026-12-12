import { Backup, BackupDownloadLink, BackupList, MaintenanceStatus } from '../models/backup';

/** Port to the server's backups (administrator only) and its maintenance status (anonymous). */
export abstract class BackupGateway {
  abstract list(): Promise<BackupList>;
  /** Starts a backup; the server answers at once and works in the background. */
  abstract create(): Promise<Backup>;
  abstract remove(id: string): Promise<void>;
  abstract downloadLink(id: string): Promise<BackupDownloadLink>;
  /** Starts a restore (after a safety backup); `confirmName` must equal the backup's name. Returns the safety backup's id. */
  abstract restore(id: string, confirmName: string): Promise<string>;
  abstract maintenance(): Promise<MaintenanceStatus>;
}
