import { computed, inject, Injectable, signal } from '@angular/core';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment, EntityId, Folder, FolderSummary, FolderTree } from '@domain/models';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { FolderGateway } from '@domain/ports/folder.gateway';

const messageOf = (error: unknown): string | undefined => (error instanceof Error ? error.message : undefined);

/**
 * The folders and files of the components of a product (spec 18). Provided by the folder browser, so every browser has its own state.
 * One component is open at a time (`ownerId`, with `currentId` the folder inside it); the folders of every component the tree opened are
 * cached per component. The server holds the truth: after each change the cached folders and the open folder's files are read again.
 */
@Injectable()
export class FolderStore {
  private readonly folderGateway = inject(FolderGateway);
  private readonly fileGateway = inject(AttachmentGateway);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  private readonly owner = signal<EntityId | null>(null);
  private readonly cache = signal<ReadonlyMap<EntityId, readonly Folder[]>>(new Map());
  private readonly items = signal<readonly Attachment[]>([]);
  private readonly counts = signal<ReadonlyMap<EntityId, FolderSummary>>(new Map());
  private readonly loadingFlag = signal(false);
  private readonly failed = signal(false);
  private readSequence = 0;
  private summaryIds: readonly EntityId[] = [];

  /** The component whose folder is open. */
  readonly ownerId = this.owner.asReadonly();
  /** The folders of the open component. */
  readonly folders = computed<readonly Folder[]>(() => this.cache().get(this.owner() ?? '') ?? []);
  /** Null = the open component's top level. */
  readonly currentId = signal<EntityId | null>(null);
  readonly files = this.items.asReadonly();
  readonly loading = this.loadingFlag.asReadonly();
  readonly loadFailed = this.failed.asReadonly();
  /** Top-level counts of the components last asked for with {@link loadSummary}. */
  readonly summary = this.counts.asReadonly();

  /** The folder trees of every component read so far. */
  readonly trees = computed<ReadonlyMap<EntityId, FolderTree>>(() => new Map([...this.cache()].map(([id, list]) => [id, new FolderTree(list)])));
  readonly tree = computed(() => new FolderTree(this.folders()));
  readonly current = computed(() => this.tree().find(this.currentId()));
  /** Top level down to the open folder (empty at the top level). */
  readonly breadcrumb = computed(() => this.tree().path(this.currentId()));
  /** The open folder's direct sub-folders. */
  readonly subfolders = computed(() => this.tree().children(this.currentId()));

  /** Starts on a component, in the given folder (an unknown folder falls back to the top level once the list is read). */
  async open(ownerId: EntityId, folderId: EntityId | null = null): Promise<void> {
    if (this.owner() !== ownerId) {
      this.owner.set(ownerId);
      this.items.set([]);
    }
    this.currentId.set(folderId);
    await this.reload();
  }

  /** Goes into a folder (null = top level) of the open component and reads its files. */
  async select(folderId: EntityId | null): Promise<void> {
    this.currentId.set(folderId);
    await this.reload();
  }

  /** Reads a component's folders once (the tree opening it); later reads come from the cache. */
  async ensure(ownerId: EntityId): Promise<void> {
    if (this.cache().has(ownerId)) return;
    try {
      this.cacheOwner(ownerId, await this.folderGateway.list(ownerId));
    } catch {
      // A component the caller cannot read keeps showing only its sub-components.
    }
  }

  /** Reads the top-level counts of these components in one call, and again after every change. A component left out has none. */
  async loadSummary(ownerIds: readonly EntityId[]): Promise<void> {
    this.summaryIds = ownerIds;
    if (!ownerIds.length) {
      this.counts.set(new Map());
      return;
    }
    try {
      const rows = await this.folderGateway.summary(ownerIds);
      if (this.summaryIds !== ownerIds) return;
      this.counts.set(new Map(rows.map((row) => [row.ownerId, row])));
    } catch {
      if (this.summaryIds === ownerIds) this.counts.set(new Map());
    }
  }

  private cacheOwner(ownerId: EntityId, list: readonly Folder[]): void {
    this.cache.update((map) => new Map(map).set(ownerId, list));
  }

  /** Reads the cached folders, the open folder's files and the counts again. The newest read wins. */
  async reload(): Promise<void> {
    const ownerId = this.owner();
    if (!ownerId) return;
    const sequence = ++this.readSequence;
    this.loadingFlag.set(true);
    try {
      const others = [...this.cache().keys()].filter((id) => id !== ownerId);
      const [folders, otherLists] = await Promise.all([
        this.folderGateway.list(ownerId),
        Promise.all(others.map((id) => this.folderGateway.list(id).then((list) => [id, list] as const, () => null))),
        this.summaryIds.length ? this.loadSummary(this.summaryIds) : Promise.resolve(),
      ]);
      if (sequence !== this.readSequence) return;
      const wanted = this.currentId();
      const folderId = wanted && folders.some((f) => f.id === wanted) ? wanted : null;
      if (folderId !== wanted) this.currentId.set(null);
      const files = await this.fileGateway.listFolder({ type: 'bom-node', id: ownerId }, folderId);
      if (sequence !== this.readSequence) return;
      this.cache.update((map) => {
        const next = new Map(map).set(ownerId, folders);
        for (const entry of otherLists) if (entry) next.set(entry[0], entry[1]);
        return next;
      });
      this.items.set(files);
      this.failed.set(false);
    } catch (error) {
      if (sequence !== this.readSequence) return;
      this.failed.set(true);
      this.toast.error('تعذّر تحميل الملفات', messageOf(error));
    } finally {
      if (sequence === this.readSequence) this.loadingFlag.set(false);
    }
  }

  async create(name: string, parentId: EntityId | null = this.currentId()): Promise<Folder | null> {
    const ownerId = this.owner();
    if (!ownerId) return null;
    try {
      const folder = await this.folderGateway.create(ownerId, parentId, name.trim());
      await this.reload();
      return folder;
    } catch (error) {
      this.toast.error('تعذّر إنشاء الفولدر', messageOf(error));
      return null;
    }
  }

  async rename(folder: Folder, name: string): Promise<boolean> {
    try {
      await this.folderGateway.rename(folder, name.trim());
      await this.reload();
      return true;
    } catch (error) {
      this.toast.error('تعذّرت إعادة التسمية', messageOf(error));
      return false;
    }
  }

  /** Moves a folder under another one (null = top level). Into itself or below itself is refused here, as the server does. */
  async move(folder: Folder, parentId: EntityId | null): Promise<boolean> {
    if (parentId === folder.parentId) return true;
    if (parentId && this.tree().subtreeIds(folder.id).has(parentId)) {
      this.toast.warning('لا يمكن نقل الفولدر إلى نفسه أو إلى أحد فولدراته الفرعية');
      return false;
    }
    try {
      await this.folderGateway.move(folder, parentId);
      await this.reload();
      return true;
    } catch (error) {
      this.toast.error('تعذّر نقل الفولدر', messageOf(error));
      return false;
    }
  }

  /** Asks first, saying how many folders and files go with it. */
  async remove(folder: Folder): Promise<boolean> {
    const tree = this.tree();
    const subfolders = tree.descendants(folder.id).length;
    const files = tree.fileTotal(folder.id);
    const parts = [subfolders ? `${subfolders} فولدر فرعي` : '', files ? `${files} ملف` : ''].filter(Boolean);
    const accepted = await this.confirm.ask({
      title: 'حذف الفولدر',
      message: parts.length ? `سيتم حذف «${folder.name}» مع ${parts.join(' و')}. لا يمكن التراجع.` : `سيتم حذف الفولدر الفارغ «${folder.name}».`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!accepted) return false;
    try {
      await this.folderGateway.remove(folder);
      if (tree.subtreeIds(folder.id).has(this.currentId() ?? '')) this.currentId.set(folder.parentId);
      await this.reload();
      this.toast.info('تم حذف الفولدر');
      return true;
    } catch (error) {
      this.toast.error('تعذّر حذف الفولدر', messageOf(error));
      return false;
    }
  }

  /** Uploads files one after the other into a folder (default: the open one); a refused file is reported and skipped. */
  async upload(files: readonly File[], folderId: EntityId | null = this.currentId()): Promise<number> {
    const ownerId = this.owner();
    if (!ownerId || !files.length) return 0;
    let count = 0;
    for (const file of files) {
      try {
        await this.fileGateway.upload({ type: 'bom-node', id: ownerId }, file, null, folderId);
        count++;
      } catch (error) {
        this.toast.error(`تعذّر رفع «${file.name}»`, messageOf(error));
      }
    }
    if (count) {
      this.toast.success(`تم رفع ${count} ملف`);
      await this.reload();
    }
    return count;
  }

  async moveFile(file: Attachment, folderId: EntityId | null): Promise<boolean> {
    if ((file.folderId ?? null) === folderId) return true;
    try {
      await this.fileGateway.move(file, folderId);
      await this.reload();
      return true;
    } catch (error) {
      this.toast.error('تعذّر نقل الملف', messageOf(error));
      return false;
    }
  }

  async removeFile(file: Attachment): Promise<boolean> {
    const accepted = await this.confirm.ask({ title: 'حذف الملف', message: `سيتم حذف «${file.name}» نهائياً.`, confirmLabel: 'حذف', danger: true });
    if (!accepted) return false;
    try {
      await this.fileGateway.remove(file);
      await this.reload();
      return true;
    } catch (error) {
      this.toast.error('تعذّر حذف الملف', messageOf(error));
      return false;
    }
  }
}
