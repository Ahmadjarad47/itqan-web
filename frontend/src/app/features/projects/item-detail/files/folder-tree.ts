import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { EntityId, FolderTree as Tree } from '@domain/models';
import { Icon } from '@shared/ui/icon/icon';

export interface TreeDrop {
  /** The folder dropped on; null = the top level. */
  readonly folderId: EntityId | null;
  readonly event: DragEvent;
}

/** The folders of a component as an expandable tree; recursive. The top-level row ("الملفات") shows with `showRoot`. */
@Component({
  selector: 'app-folder-tree',
  imports: [Icon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './folder-tree.html',
  styleUrl: './folder-tree.scss',
})
export class FolderTree {
  readonly tree = input.required<Tree>();
  readonly parentId = input<EntityId | null>(null);
  readonly showRoot = input(false);
  readonly rootLabel = input('الملفات');
  readonly currentId = input<EntityId | null>(null);
  readonly expanded = input<ReadonlySet<EntityId>>(new Set());
  /** When set, only these folders show (a search) and they all show open. */
  readonly visible = input<ReadonlySet<EntityId> | null>(null);
  /** Folders that cannot be picked (the move dialog). */
  readonly disabled = input<ReadonlySet<EntityId>>(new Set());
  /** Folders accept dragged files and folders. */
  readonly droppable = input(false);

  readonly pick = output<EntityId | null>();
  readonly toggle = output<EntityId>();
  readonly dropped = output<TreeDrop>();

  protected readonly over = signal<EntityId | 'root' | null>(null);

  protected rows() {
    const visible = this.visible();
    return this.tree()
      .children(this.parentId())
      .filter((folder) => !visible || visible.has(folder.id));
  }

  protected isOpen(id: EntityId): boolean {
    return this.visible() ? true : this.expanded().has(id);
  }

  protected hasChildren(id: EntityId): boolean {
    const visible = this.visible();
    return this.tree()
      .children(id)
      .some((child) => !visible || visible.has(child.id));
  }

  protected allowDrop(event: DragEvent, folderId: EntityId | null): void {
    if (!this.droppable() || (folderId && this.disabled().has(folderId))) return;
    event.preventDefault();
    this.over.set(folderId ?? 'root');
  }

  protected leave(): void {
    this.over.set(null);
  }

  protected drop(event: DragEvent, folderId: EntityId | null): void {
    if (!this.droppable()) return;
    event.preventDefault();
    event.stopPropagation();
    this.over.set(null);
    this.dropped.emit({ folderId, event });
  }
}
