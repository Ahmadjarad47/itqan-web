import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { AttachmentStore } from '@application/state/attachment.store';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment, EntityId, PurchaseStageKey } from '@domain/models';
import { AttachmentList } from '@shared/ui/file-drop/attachment-list';
import { FileDrop, RejectedFile } from '@shared/ui/file-drop/file-drop';

/**
 * The files of one contact, quote or award of a purchase request (spec 11, T24): they belong to that supplier's row, not to the
 * stage as a whole. `stage` says which kind of row it is (rfq-sent: contact, options-presented: quote, po-created, delivered or
 * quality-control: award).
 */
@Component({
  selector: 'app-sub-files',
  imports: [FileDrop, AttachmentList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-file-drop kind="document" [compact]="true" [label]="label()" (added)="add($event)" (rejected)="reject($event)" />
    <app-attachment-list [attachments]="files()" emptyText="" (removed)="remove($event)" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 160px;
    }
  `,
})
export class SubFiles {
  private readonly store = inject(AttachmentStore);
  private readonly toast = inject(ToastService);

  readonly requestId = input.required<EntityId>();
  readonly stage = input.required<PurchaseStageKey>();
  readonly subId = input.required<EntityId>();
  readonly label = input('رفع مستند');

  protected readonly files = signal<Attachment[]>([]);

  private readonly load = effect(() => {
    const owner = { type: 'purchase' as const, id: this.requestId(), subKey: this.stage(), subId: this.subId() };
    this.store.revision();
    untracked(() => void this.store.list(owner).then((list) => this.files.set(list), () => undefined));
  });

  protected async add(picked: Attachment[]): Promise<void> {
    const saved = await this.store.upload({ type: 'purchase', id: this.requestId(), subKey: this.stage(), subId: this.subId() }, picked);
    if (saved.length) {
      this.files.update((list) => [...list, ...saved]);
      this.toast.success(`تم رفع ${saved.length} مستند`);
    }
  }

  protected reject(files: RejectedFile[]): void {
    this.toast.warning('ملفات غير مقبولة', files.map((f) => f.name).join('، '));
  }

  protected async remove(id: EntityId): Promise<void> {
    const file = this.files().find((f) => f.id === id);
    if (file && (await this.store.remove(file))) this.files.update((list) => list.filter((f) => f.id !== id));
  }
}
