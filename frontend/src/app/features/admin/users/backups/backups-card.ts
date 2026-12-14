import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { BackupStore } from '@application/state/backup.store';
import { SessionStore } from '@application/state/session.store';
import { ConfirmService } from '@core/feedback/confirm.service';
import { MaintenanceService } from '@core/maintenance/maintenance.service';
import { ToastService } from '@core/feedback/toast.service';
import { Backup } from '@domain/models';
import { ApiError } from '@infrastructure/http/api-error';
import { ArDatePipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { formatBytes } from './bytes';

export const BACKUP_POLL_MS = 3000;

const KINDS: Record<Backup['kind'], string> = { manual: 'يدوية', 'before-restore': 'قبل الاستعادة', scheduled: 'تلقائية' };
const STATUSES: Record<Backup['status'], string> = { running: 'جارٍ', ready: 'جاهزة', failed: 'فشلت' };

/** «النسخ الاحتياطي»: the server's backups, with create / download / restore / delete. Shown to the administrator only. */
@Component({
  selector: 'app-backups-card',
  imports: [Icon, Modal, EmptyState, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './backups-card.html',
  styleUrl: './backups-card.scss',
})
export class BackupsCard {
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly maintenance = inject(MaintenanceService);
  private readonly document = inject(DOCUMENT);
  protected readonly store = inject(BackupStore);

  protected readonly visible = this.session.isAdministrator;
  protected readonly kinds = KINDS;
  protected readonly statuses = STATUSES;
  protected readonly bytes = formatBytes;

  protected readonly loadFailed = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly downloading = signal<string | null>(null);
  protected readonly restoring = signal<Backup | null>(null);
  protected readonly restoreOpen = signal(false);
  protected readonly typedName = signal('');
  protected readonly restoreSending = signal(false);

  /** Create and restore wait while one backup or restore holds the server's single slot. */
  protected readonly blocked = computed(() => this.store.working() || this.creating() || this.restoreSending());
  protected readonly nameMatches = computed(() => {
    const target = this.restoring();
    return !!target && this.typedName() === target.name;
  });

  constructor() {
    // Read the list once the card is shown, then every 3 seconds while something runs; stops when idle and when the card goes away.
    let started = false;
    effect((onCleanup) => {
      if (!this.visible()) return;
      if (!started) {
        started = true;
        void this.refresh();
      }
      if (!this.store.working()) return;
      const timer = setInterval(() => void this.refresh(), BACKUP_POLL_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected async refresh(): Promise<void> {
    try {
      await this.store.load();
      this.loadFailed.set(null);
    } catch (error) {
      this.loadFailed.set(message(error));
    }
  }

  protected async create(): Promise<void> {
    if (this.blocked()) return;
    this.creating.set(true);
    try {
      await this.store.create();
      this.toast.info('بدأ إنشاء النسخة الاحتياطية', 'ستظهر في القائمة جاهزةً عند اكتمالها.');
    } catch (error) {
      this.toast.error('تعذّر إنشاء النسخة الاحتياطية', message(error));
      void this.refresh();
    } finally {
      this.creating.set(false);
    }
  }

  protected async download(backup: Backup): Promise<void> {
    this.downloading.set(backup.id);
    try {
      const link = await this.store.downloadLink(backup.id);
      // The browser saves the file straight to disk from the one-time address.
      const anchor = this.document.createElement('a');
      anchor.href = link.url;
      anchor.download = `${backup.name}.tar`;
      anchor.rel = 'noopener';
      this.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      this.toast.error('تعذّر تنزيل النسخة الاحتياطية', message(error));
    } finally {
      this.downloading.set(null);
    }
  }

  protected async remove(backup: Backup): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف النسخة الاحتياطية',
      message: `سيُحذف الأرشيف «${backup.name}» من الخادم نهائياً ولا يمكن التراجع عن ذلك.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!accepted) return;
    try {
      await this.store.remove(backup.id);
      this.toast.success('تم حذف النسخة الاحتياطية', backup.name);
    } catch (error) {
      this.toast.error('تعذّر حذف النسخة الاحتياطية', message(error));
      void this.refresh();
    }
  }

  protected openRestore(backup: Backup): void {
    this.restoring.set(backup);
    this.typedName.set('');
    this.restoreOpen.set(true);
  }

  protected async confirmRestore(): Promise<void> {
    const backup = this.restoring();
    if (!backup || !this.nameMatches() || this.restoreSending()) return;
    this.restoreSending.set(true);
    try {
      const safetyBackupId = await this.store.restore(backup.id, this.typedName());
      this.restoreOpen.set(false);
      // The system goes into maintenance now: cover the screen and wait for this restore's end.
      this.maintenance.enter({ safetyBackupId });
    } catch (error) {
      this.toast.error('تعذّرت الاستعادة', message(error));
    } finally {
      this.restoreSending.set(false);
    }
  }
}

const message = (error: unknown) => (error instanceof ApiError ? error.message : 'حدث خطأ غير متوقع.');
