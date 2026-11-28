import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { AttachmentStore } from '@application/state/attachment.store';
import { TaskStore } from '@application/state/task.store';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment, EntityId } from '@domain/models';
import { AttachmentList } from '@shared/ui/file-drop/attachment-list';
import { FileDrop, RejectedFile } from '@shared/ui/file-drop/file-drop';
import { Icon } from '@shared/ui/icon/icon';

/** Files attached to one task: a drop area and the list. The list is read when the task opens and whenever someone changes a file. */
@Component({
  selector: 'app-task-files',
  imports: [AttachmentList, FileDrop, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h4 class="section-title"><app-icon name="file" [size]="15" /> مرفقات المهمة @if (files().length) {<span class="subtle num">({{ files().length }})</span>}</h4>
    <app-file-drop kind="document" [compact]="true" label="رفع ملفات" (added)="add($event)" (rejected)="reject($event)" />
    <app-attachment-list [attachments]="files()" emptyText="لا توجد مرفقات" (removed)="remove($event)" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
  `,
})
export class TaskFiles {
  private readonly tasks = inject(TaskStore);
  private readonly toast = inject(ToastService);
  private readonly revision = inject(AttachmentStore).revision;

  readonly taskId = input.required<EntityId>();

  protected readonly files = computed(() => this.tasks.find(this.taskId())?.attachments ?? []);

  private readonly load = effect(() => {
    const id = this.taskId();
    this.revision();
    untracked(() => void this.tasks.loadFiles(id));
  });

  protected async add(picked: Attachment[]): Promise<void> {
    const count = await this.tasks.addFiles(this.taskId(), picked);
    if (count) this.toast.success(`تم رفع ${count} ملف`);
  }

  protected reject(rejected: RejectedFile[]): void {
    this.toast.warning('ملفات غير مقبولة', rejected.map((f) => f.name).join('، '));
  }

  protected remove(attachmentId: EntityId): void {
    void this.tasks.removeFile(this.taskId(), attachmentId);
  }
}
