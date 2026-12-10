import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AttachmentStore } from '@application/state/attachment.store';
import { BomStore } from '@application/state/bom.store';
import { FileTypeStore } from '@application/state/file-type.store';
import { FolderStore } from '@application/state/folder.store';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment, EntityId, fileExtension, Folder, folderNameError } from '@domain/models';
import { componentNode, fileNodeKey, FileTreeNode, folderNode, ProductFileTree } from '@domain/rules';
import { ArDatePipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { FileDrop, RejectedFile } from '@shared/ui/file-drop/file-drop';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { FileTree, FileTreeDrop } from './file-tree';
import { FolderTree as FolderTreeView } from './folder-tree';
import { RowMenu, RowMenuItem } from './row-menu';

type Dragged = { readonly kind: 'file'; readonly file: Attachment } | { readonly kind: 'folder'; readonly folder: Folder };
type MoveSubject = Dragged;
interface NameDialog {
  readonly mode: 'create' | 'rename';
  readonly parentId: EntityId | null;
  readonly folder?: Folder;
}

const ICON_BY_EXTENSION: Record<string, string> = {
  pdf: 'file',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  step: 'cube',
  stp: 'cube',
  iges: 'cube',
  igs: 'cube',
  sldprt: 'cube',
  sldasm: 'cube',
  dxf: 'layers',
  dwg: 'layers',
  xlsx: 'table',
  xls: 'table',
  docx: 'clipboard',
  doc: 'clipboard',
  zip: 'archive',
};

/**
 * The files of a product as a tree of folders (spec 18, D10): every component is an automatic folder holding its sub-components, then the
 * folders and files its team made. The open component and folder are in the URL (`at`, `folder`). Read-only without edit rights.
 */
@Component({
  selector: 'app-folder-browser',
  imports: [Icon, RouterLink, FileDrop, Modal, EmptyState, ArDatePipe, FolderTreeView, FileTree, RowMenu],
  providers: [FolderStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './folder-browser.html',
  styleUrl: './folder-browser.scss',
})
export class FolderBrowser {
  protected readonly store = inject(FolderStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly attachments = inject(AttachmentStore);
  private readonly fileTypes = inject(FileTypeStore);
  private readonly bom = inject(BomStore);

  readonly projectId = input.required<EntityId>();
  readonly nodeId = input.required<EntityId>();
  readonly canEdit = input(false);
  /** The component whose folder is open (the page's `at` query parameter); the page's own component when missing or foreign. */
  readonly at = input<string | null | undefined>(null);
  /** The folder to open inside it (the page's `folder` query parameter). */
  readonly folder = input<string | null | undefined>(null);

  protected readonly search = signal('');
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly dragged = signal<Dragged | null>(null);
  protected readonly paneOver = signal(false);
  protected readonly cardOver = signal<EntityId | null>(null);

  /** The open component: `at` when it belongs to this product, else the page's component. */
  protected readonly openId = computed<EntityId>(() => {
    const at = this.at();
    return at && this.bom.tree().node(at) && this.bom.tree().path(at)[0]?.id === this.rootId() ? at : this.nodeId();
  });
  protected readonly rootId = computed<EntityId>(() => this.bom.tree().path(this.nodeId())[0]?.id ?? this.nodeId());
  protected readonly model = computed(() => new ProductFileTree(this.bom.tree(), this.store.trees()));
  protected readonly rootNode = computed(() => componentNode(this.rootId()));
  protected readonly currentNode = computed<FileTreeNode>(() => {
    const folder = this.store.currentId();
    return folder ? folderNode(this.openId(), folder) : componentNode(this.openId());
  });
  protected readonly currentKey = computed(() => fileNodeKey(this.currentNode()));
  protected readonly visible = computed(() => (this.search().trim() ? this.model().matching(this.search(), this.rootId()) : null));
  protected readonly components = computed(() => this.bom.tree().path(this.openId()));
  protected readonly subComponents = computed(() => this.bom.tree().children(this.openId()));
  protected readonly atTop = computed(() => this.store.currentId() === null);
  protected readonly dropOwner = computed(() => (this.canEdit() ? this.openId() : null));
  protected readonly title = computed(() => (this.atTop() ? this.model().label(componentNode(this.openId())) : (this.store.current()?.name ?? '')));
  protected readonly isEmpty = computed(() => (this.atTop() ? !this.subComponents().length : true) && !this.store.subfolders().length && !this.store.files().length);

  // dialogs
  protected readonly nameOpen = signal(false);
  protected readonly nameDialog = signal<NameDialog | null>(null);
  protected readonly nameValue = signal('');
  protected readonly nameTouched = signal(false);
  protected readonly busy = signal(false);
  protected readonly nameError = computed(() => (this.nameTouched() ? folderNameError(this.nameValue()) : null));

  protected readonly moveOpen = signal(false);
  protected readonly moveSubject = signal<MoveSubject | null>(null);
  protected readonly moveTarget = signal<EntityId | null>(null);
  protected readonly moveDisabled = computed(() => {
    const subject = this.moveSubject();
    return subject?.kind === 'folder' ? this.store.tree().subtreeIds(subject.folder.id) : new Set<EntityId>();
  });
  protected readonly moveExpanded = computed<ReadonlySet<EntityId>>(() => new Set(this.store.folders().filter((f) => f.folderCount > 0).map((f) => f.id)));
  protected readonly moveUnchanged = computed(() => {
    const subject = this.moveSubject();
    if (!subject) return true;
    const from = subject.kind === 'file' ? (subject.file.folderId ?? null) : subject.folder.parentId;
    return from === this.moveTarget();
  });

  protected readonly folderMenu = computed<readonly RowMenuItem[]>(() => [
    { key: 'open', label: 'فتح', icon: 'folder-open' },
    ...(this.canEdit()
      ? [
          { key: 'rename', label: 'إعادة تسمية', icon: 'edit' },
          { key: 'move', label: 'نقل إلى…', icon: 'arrow-left' },
          { key: 'delete', label: 'حذف', icon: 'trash', danger: true },
        ]
      : []),
  ]);
  protected readonly fileMenu = computed<readonly RowMenuItem[]>(() => [
    { key: 'open', label: 'فتح', icon: 'eye' },
    ...(this.canEdit() ? [{ key: 'move', label: 'نقل إلى…', icon: 'arrow-left' }] : []),
    { key: 'download', label: 'تنزيل', icon: 'download' },
    ...(this.canEdit() ? [{ key: 'delete', label: 'حذف', icon: 'trash', danger: true }] : []),
  ]);

  protected readonly componentMenu: readonly RowMenuItem[] = [
    { key: 'open', label: 'فتح', icon: 'folder-open' },
    { key: 'page', label: 'فتح صفحة المكوّن', icon: 'cube' },
  ];

  private readonly follow = effect(() => {
    const owner = this.openId();
    const folder = this.folder() ?? null;
    untracked(() => void (this.store.ownerId() === owner ? this.store.select(folder) : this.store.open(owner, folder)));
  });

  /** The components down to the open one have their folders read, so the tree shows which of them have any. */
  private readonly readPath = effect(() => {
    const path = this.components().map((n) => n.id);
    untracked(() => path.forEach((id) => void this.store.ensure(id)));
  });

  /** The sub-components on screen: their counts come in one call. */
  private readonly readCounts = effect(() => {
    const ids = this.subComponents().map((n) => n.id);
    untracked(() => void this.store.loadSummary(ids));
  });

  /** Someone else (or another tab) changed files or folders: read again. */
  private readonly live = effect(() => {
    this.attachments.revision();
    this.attachments.folderRevision();
    untracked(() => void this.store.reload());
  });

  /** The path from the product root to the open component and folder stays open in the tree. */
  private readonly reveal = effect(() => {
    const keys = this.model().ancestry(this.currentNode()).map(fileNodeKey);
    untracked(() => this.expanded.update((set) => (keys.every((key) => set.has(key)) ? set : new Set([...set, ...keys]))));
  });

  constructor() {
    void this.fileTypes.load();
  }

  // ---- navigation ----

  /** Opens a folder of a component (null = its top level); `at` is left out of the URL for the page's own component. */
  protected go(ownerId: EntityId, folderId: EntityId | null): void {
    void this.router.navigate([], { queryParams: { at: ownerId === this.nodeId() ? null : ownerId, folder: folderId }, queryParamsHandling: 'merge', replaceUrl: false });
  }

  protected goTo(node: FileTreeNode): void {
    this.go(this.model().ownerOf(node), node.type === 'folder' ? node.folderId : null);
  }

  protected toggle(node: FileTreeNode): void {
    const key = fileNodeKey(node);
    if (node.type === 'component') void this.store.ensure(node.nodeId);
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected fileLink(file: Attachment): unknown[] {
    return ['/projects', this.projectId(), 'items', this.nodeId(), 'files', file.id];
  }

  protected fileQuery(): Record<string, string | null> {
    return { at: this.openId() === this.nodeId() ? null : this.openId(), folder: this.store.currentId() };
  }

  protected componentLabel(nodeId: EntityId): string {
    return this.model().label(componentNode(nodeId));
  }

  protected componentInfo(nodeId: EntityId): string {
    return `${this.bom.tree().children(nodeId).length} مكوّن فرعي · ${this.store.summary().get(nodeId)?.fileCount ?? 0} ملف`;
  }

  protected onComponentMenu(nodeId: EntityId, key: string): void {
    if (key === 'open') this.go(nodeId, null);
    else void this.router.navigate(['/projects', this.projectId(), 'items', nodeId]);
  }

  protected iconOf(name: string): string {
    return ICON_BY_EXTENSION[fileExtension(name)] ?? 'file';
  }

  protected size(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  protected folderInfo(folder: Folder): string {
    return `${folder.folderCount} مجلد · ${folder.fileCount} ملف`;
  }

  // ---- menus ----

  protected onFolderMenu(folder: Folder, key: string): void {
    switch (key) {
      case 'open':
        this.go(this.openId(), folder.id);
        break;
      case 'rename':
        this.openName({ mode: 'rename', parentId: folder.parentId, folder });
        break;
      case 'move':
        this.openMove({ kind: 'folder', folder });
        break;
      case 'delete':
        void this.store.remove(folder);
        break;
    }
  }

  protected onFileMenu(file: Attachment, key: string): void {
    switch (key) {
      case 'open':
        void this.router.navigate(this.fileLink(file), { queryParams: this.fileQuery() });
        break;
      case 'move':
        this.openMove({ kind: 'file', file });
        break;
      case 'download':
        void this.attachments.download(file);
        break;
      case 'delete':
        void this.store.removeFile(file);
        break;
    }
  }

  // ---- create / rename ----

  protected openName(dialog: NameDialog): void {
    this.nameDialog.set(dialog);
    this.nameValue.set(dialog.folder?.name ?? '');
    this.nameTouched.set(false);
    this.nameOpen.set(true);
  }

  protected newFolder(parentId: EntityId | null): void {
    this.openName({ mode: 'create', parentId });
  }

  protected async saveName(): Promise<void> {
    const dialog = this.nameDialog();
    if (!dialog) return;
    this.nameTouched.set(true);
    if (folderNameError(this.nameValue())) return;
    this.busy.set(true);
    try {
      if (dialog.mode === 'create') {
        const created = await this.store.create(this.nameValue(), dialog.parentId);
        if (created) {
          this.nameOpen.set(false);
          if (dialog.parentId) this.expanded.update((set) => new Set([...set, `f:${dialog.parentId}`]));
        }
      } else if (dialog.folder && (await this.store.rename(dialog.folder, this.nameValue()))) {
        this.nameOpen.set(false);
      }
    } finally {
      this.busy.set(false);
    }
  }

  // ---- move dialog ----

  protected openMove(subject: MoveSubject): void {
    this.moveSubject.set(subject);
    this.moveTarget.set(subject.kind === 'file' ? (subject.file.folderId ?? null) : subject.folder.parentId);
    this.moveOpen.set(true);
  }

  protected async confirmMove(): Promise<void> {
    const subject = this.moveSubject();
    if (!subject || this.moveUnchanged()) return;
    this.busy.set(true);
    try {
      const done = subject.kind === 'file' ? await this.store.moveFile(subject.file, this.moveTarget()) : await this.store.move(subject.folder, this.moveTarget());
      if (done) this.moveOpen.set(false);
    } finally {
      this.busy.set(false);
    }
  }

  // ---- upload ----

  protected async onPicked(picked: Attachment[]): Promise<void> {
    await this.store.upload(picked.flatMap((p) => (p.file ? [p.file] : [])));
  }

  protected onRejected(rejected: RejectedFile[]): void {
    this.toast.warning('ملفات غير مقبولة', rejected.map((f) => f.name).join('، '));
  }

  // ---- drag and drop ----

  private static hasOsFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
  }

  protected startDrag(event: DragEvent, item: Dragged): void {
    if (!this.canEdit()) {
      event.preventDefault();
      return;
    }
    this.dragged.set(item);
    event.dataTransfer?.setData('text/plain', item.kind === 'file' ? item.file.name : item.folder.name);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected endDrag(): void {
    this.dragged.set(null);
    this.cardOver.set(null);
  }

  protected paneDragOver(event: DragEvent): void {
    if (!this.canEdit() || !FolderBrowser.hasOsFiles(event)) return;
    event.preventDefault();
    this.paneOver.set(true);
  }

  protected paneDragLeave(event: DragEvent, pane: HTMLElement): void {
    if (!pane.contains(event.relatedTarget as Node | null)) this.paneOver.set(false);
  }

  protected cardDragOver(event: DragEvent, folder: Folder): void {
    if (!this.canEdit()) return;
    const item = this.dragged();
    if (item?.kind === 'folder' && item.folder.id === folder.id) return;
    if (!item && !FolderBrowser.hasOsFiles(event)) return;
    event.preventDefault();
    this.cardOver.set(folder.id);
  }

  protected onDrop(event: DragEvent, folderId: EntityId | null): void {
    event.preventDefault();
    event.stopPropagation();
    this.paneOver.set(false);
    this.cardOver.set(null);
    if (!this.canEdit()) return;
    const files = Array.from(event.dataTransfer?.files ?? []);
    const item = this.dragged();
    this.dragged.set(null);
    if (files.length) {
      void this.uploadDropped(files, folderId);
    } else if (item?.kind === 'file') {
      void this.store.moveFile(item.file, folderId);
    } else if (item?.kind === 'folder') {
      void this.store.move(item.folder, folderId);
    }
  }

  protected onTreeDrop(drop: FileTreeDrop): void {
    this.onDrop(drop.event, drop.node.type === 'folder' ? drop.node.folderId : null);
  }

  private async uploadDropped(files: File[], folderId: EntityId | null): Promise<void> {
    await this.fileTypes.load(true);
    const allowed = this.fileTypes.allExtensions();
    const accepted = files.filter((f) => allowed.includes(fileExtension(f.name)));
    const refused = files.filter((f) => !accepted.includes(f));
    if (refused.length) this.toast.warning('ملفات غير مقبولة', refused.map((f) => f.name).join('، '));
    await this.store.upload(accepted, folderId);
  }
}
