import { computed, inject, Injectable, signal } from '@angular/core';
import { Backup, BackupBusy, BackupDownloadLink } from '@domain/models';
import { BackupGateway } from '@domain/ports/backup.gateway';

/** The server's backups (administrator only): the list, the free disk space and whether a backup or restore holds the single slot. */
@Injectable({ providedIn: 'root' })
export class BackupStore {
  private readonly gateway = inject(BackupGateway);

  readonly items = signal<readonly Backup[]>([]);
  readonly freeBytes = signal<number | null>(null);
  readonly busy = signal<BackupBusy | null>(null);
  readonly loaded = signal(false);

  /** Something is running: the list must be read again until it is not. */
  readonly working = computed(() => this.busy() !== null || this.items().some((backup) => backup.status === 'running'));

  async load(): Promise<void> {
    const list = await this.gateway.list();
    this.items.set(list.items);
    this.freeBytes.set(list.freeBytes);
    this.busy.set(list.busy);
    this.loaded.set(true);
  }

  async create(): Promise<Backup> {
    const created = await this.gateway.create();
    // Show the new row at once; the next read replaces it with the server's list.
    this.items.update((items) => [created, ...items.filter((item) => item.id !== created.id)]);
    this.busy.set({ operation: 'backup', backupId: created.id, startedAt: created.createdAt });
    return created;
  }

  async remove(id: string): Promise<void> {
    await this.gateway.remove(id);
    this.items.update((items) => items.filter((item) => item.id !== id));
  }

  downloadLink(id: string): Promise<BackupDownloadLink> {
    return this.gateway.downloadLink(id);
  }

  /** Returns the id of the safety backup the server makes first. */
  async restore(id: string, confirmName: string): Promise<string> {
    const safetyBackupId = await this.gateway.restore(id, confirmName);
    this.busy.set({ operation: 'restore', backupId: id, startedAt: new Date().toISOString() });
    return safetyBackupId;
  }
}
