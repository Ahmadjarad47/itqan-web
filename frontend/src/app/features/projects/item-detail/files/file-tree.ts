import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FileTreeNode, fileNodeKey, ProductFileTree } from '@domain/rules';
import { Icon } from '@shared/ui/icon/icon';
import { EntityId } from '@domain/models';

export interface FileTreeDrop {
  /** The node dropped on: the component itself (its top level) or one of its folders. */
  readonly node: FileTreeNode;
  readonly event: DragEvent;
}

/** The product tree as a file tree (spec 18 D10): components are automatic folders, a component's own folders sit below its sub-components. Recursive. */
@Component({
  selector: 'app-file-tree',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-tree.html',
  styleUrl: './folder-tree.scss',
})
export class FileTree {
  readonly model = input.required<ProductFileTree>();
  /** The node whose children this level lists; with `root` set, the root node itself is the only row. */
  readonly parent = input<FileTreeNode | null>(null);
  readonly root = input<FileTreeNode | null>(null);
  readonly currentKey = input<string | null>(null);
  readonly expanded = input<ReadonlySet<string>>(new Set());
  /** When set, only these keys show (a search) and they all show open. */
  readonly visible = input<ReadonlySet<string> | null>(null);
  /** Dragged files and folders may be dropped on the nodes of this component only (spec 18 D3); null = no dropping. */
  readonly dropOwner = input<EntityId | null>(null);

  readonly pick = output<FileTreeNode>();
  readonly toggle = output<FileTreeNode>();
  readonly dropped = output<FileTreeDrop>();

  protected readonly over = signal<string | null>(null);
  protected readonly key = fileNodeKey;

  protected rows(): readonly FileTreeNode[] {
    const root = this.root();
    const nodes = root ? [root] : this.parent() ? this.model().children(this.parent()!) : [];
    const visible = this.visible();
    return visible ? nodes.filter((n) => visible.has(fileNodeKey(n))) : nodes;
  }

  protected isOpen(node: FileTreeNode): boolean {
    return this.visible() ? true : this.expanded().has(fileNodeKey(node));
  }

  protected hasChildren(node: FileTreeNode): boolean {
    const visible = this.visible();
    if (!visible) return this.model().hasChildren(node);
    return this.model().children(node).some((child) => visible.has(fileNodeKey(child)));
  }

  protected canDrop(node: FileTreeNode): boolean {
    const owner = this.dropOwner();
    return !!owner && this.model().ownerOf(node) === owner;
  }

  protected allowDrop(event: DragEvent, node: FileTreeNode): void {
    if (!this.canDrop(node)) return;
    event.preventDefault();
    this.over.set(fileNodeKey(node));
  }

  protected leave(): void {
    this.over.set(null);
  }

  protected drop(event: DragEvent, node: FileTreeNode): void {
    if (!this.canDrop(node)) return;
    event.preventDefault();
    event.stopPropagation();
    this.over.set(null);
    this.dropped.emit({ node, event });
  }

  protected icon(node: FileTreeNode): string {
    if (node.type === 'component') return 'cube';
    return fileNodeKey(node) === this.currentKey() ? 'folder-open' : 'folder';
  }

  protected label(node: FileTreeNode): string {
    return this.model().label(node);
  }
}
