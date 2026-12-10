import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AttachmentStore } from '@application/state/attachment.store';
import { Attachment, EntityId, fileExtension } from '@domain/models';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { Icon } from '@shared/ui/icon/icon';
import { FileViewer } from '@shared/viewers/file-viewer';
import { viewerFor } from '@shared/viewers/viewer-registry';

type LoadState = 'loading' | 'ready' | 'error';

/** One component file in the in-app viewer, with previous/next among the files of its folder. */
@Component({
  selector: 'app-file-viewer-page',
  imports: [RouterLink, Icon, FileViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-viewer-page.html',
  styleUrl: './file-viewer-page.scss',
})
export class FileViewerPage {
  private readonly gateway = inject(AttachmentGateway);
  private readonly attachments = inject(AttachmentStore);

  readonly projectId = input.required<EntityId>();
  readonly nodeId = input.required<EntityId>();
  readonly fileId = input.required<EntityId>();
  /** The folder the file was opened from (query parameter `folder`); the file's own folder when missing. */
  readonly folder = input<string>();
  /** The component that owns the file (query parameter `at`, D10); the route's component when missing. */
  readonly at = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly error = signal('');
  protected readonly file = signal<Attachment | null>(null);
  protected readonly blob = signal<Blob | null>(null);
  protected readonly previewBlob = signal<Blob | null>(null);
  private readonly siblings = signal<readonly Attachment[]>([]);
  private sequence = 0;

  protected readonly folderId = computed(() => this.folder() ?? this.file()?.folderId ?? null);
  protected readonly ownerId = computed(() => this.at() ?? this.nodeId());
  /** Back and previous/next keep the owner and the folder; `at` is left out when it is the route's own component. */
  protected readonly backQuery = computed(() => ({ at: this.at() && this.at() !== this.nodeId() ? this.at() : null, folder: this.folderId() }));
  protected readonly position = computed(() => this.siblings().findIndex((f) => f.id === this.fileId()));
  protected readonly previous = computed(() => (this.position() > 0 ? this.siblings()[this.position() - 1] : null));
  protected readonly next = computed(() => {
    const index = this.position();
    return index >= 0 && index < this.siblings().length - 1 ? this.siblings()[index + 1] : null;
  });

  private readonly load = effect(() => {
    const id = this.fileId();
    this.attachments.revision();
    untracked(() => void this.read(id));
  });

  protected retry(): void {
    void this.read(this.fileId());
  }

  /** Office files open in the editor, which loads the file itself, so the bytes are not fetched. */
  protected isOffice(file: Attachment): boolean {
    return viewerFor(file.name) === 'office';
  }

  protected download(): void {
    const file = this.file();
    if (file) void this.attachments.download(file);
  }

  private async read(id: EntityId): Promise<void> {
    const sequence = ++this.sequence;
    const current = this.file();
    if (current?.id !== id) {
      this.state.set('loading');
      this.blob.set(null);
      this.previewBlob.set(null);
    }
    try {
      const file = await this.gateway.get(id);
      const wantsPreview = fileExtension(file.name) === 'dwg' && file.previewStatus === 'ready';
      const office = this.isOffice(file);
      const [blob, preview, siblings] = await Promise.all([
        office ? Promise.resolve(null) : this.gateway.download(id),
        wantsPreview ? this.gateway.preview(id).catch(() => null) : Promise.resolve(null),
        this.gateway.listFolder({ type: 'bom-node', id: this.ownerId() }, file.folderId ?? null).catch(() => [] as Attachment[]),
      ]);
      if (sequence !== this.sequence) return;
      this.file.set(file);
      this.blob.set(blob);
      this.previewBlob.set(preview);
      this.siblings.set(siblings);
      this.state.set('ready');
    } catch (cause) {
      if (sequence !== this.sequence) return;
      this.error.set(cause instanceof Error && cause.message ? cause.message : 'تعذّر فتح الملف');
      this.state.set('error');
    }
  }
}
