import { inject, Injectable, signal } from '@angular/core';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment } from '@domain/models';
import { AttachmentGateway, AttachmentOwner } from '@domain/ports/attachment.gateway';

/** Files attached to records. Each upload goes to the server; the lists the screens show are what the server holds. */
@Injectable({ providedIn: 'root' })
export class AttachmentStore {
  private readonly gateway = inject(AttachmentGateway);
  private readonly toast = inject(ToastService);

  /** Goes up whenever someone attaches or removes a file; screens showing files read it to read their lists again. */
  readonly revision = signal(0);

  changed(): void {
    this.revision.update((n) => n + 1);
  }

  /** Goes up whenever a component's folders change (live `folder` events). */
  readonly folderRevision = signal(0);

  foldersChanged(): void {
    this.folderRevision.update((n) => n + 1);
  }

  /** The files of one record (a purchase request: of one stage). */
  list(owner: AttachmentOwner): Promise<Attachment[]> {
    return this.gateway.list(owner);
  }

  /** Uploads the picked files; returns what the server accepted. A refused file is reported and skipped. */
  async upload(owner: AttachmentOwner, picked: readonly Attachment[]): Promise<Attachment[]> {
    const saved: Attachment[] = [];
    for (const item of picked) {
      if (!item.file) continue;
      try {
        saved.push(await this.gateway.upload(owner, item.file, item.kind));
      } catch (error) {
        this.toast.error(`تعذّر رفع «${item.name}»`, error instanceof Error ? error.message : undefined);
      }
    }
    return saved;
  }

  async remove(attachment: Attachment): Promise<boolean> {
    try {
      await this.gateway.remove(attachment);
      return true;
    } catch (error) {
      this.toast.error('تعذّر حذف الملف', error instanceof Error ? error.message : undefined);
      return false;
    }
  }

  /** Downloads the file with its original name. */
  async download(attachment: Attachment): Promise<void> {
    try {
      const blob = await this.gateway.download(attachment.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      this.toast.error('تعذّر تنزيل الملف', error instanceof Error ? error.message : undefined);
    }
  }
}
