import { BomNode, EntityId, Folder, FolderTree } from '../models';
import { BomTree } from './bom-tree';

/** A node of the file tree (spec 18 D10): an automatic component folder, or a folder a user made inside a component. */
export type FileTreeNode =
  | { readonly type: 'component'; readonly nodeId: EntityId }
  | { readonly type: 'folder'; readonly ownerId: EntityId; readonly folderId: EntityId };

export const componentNode = (nodeId: EntityId): FileTreeNode => ({ type: 'component', nodeId });
export const folderNode = (ownerId: EntityId, folderId: EntityId): FileTreeNode => ({ type: 'folder', ownerId, folderId });

/** The key a node has in sets and track expressions. */
export const fileNodeKey = (node: FileTreeNode): string => (node.type === 'component' ? `c:${node.nodeId}` : `f:${node.folderId}`);

/**
 * The file tree of a product: every component is a folder (code and name) holding its sub-components in product order, then the
 * folders its team made. User folders are read per component, so a component whose folders are not loaded yet shows only its sub-components.
 */
export class ProductFileTree {
  constructor(
    private readonly bom: BomTree,
    private readonly folders: ReadonlyMap<EntityId, FolderTree>,
  ) {}

  /** Whether the component's own folders were read. */
  loaded(ownerId: EntityId): boolean {
    return this.folders.has(ownerId);
  }

  component(nodeId: EntityId): BomNode | undefined {
    return this.bom.node(nodeId);
  }

  folder(ownerId: EntityId, folderId: EntityId): Folder | undefined {
    return this.folders.get(ownerId)?.find(folderId);
  }

  label(node: FileTreeNode): string {
    if (node.type === 'folder') return this.folder(node.ownerId, node.folderId)?.name ?? '';
    const component = this.bom.node(node.nodeId);
    return component ? `${component.code} · ${component.name}` : '';
  }

  /** The component a node belongs to (itself for a component). */
  ownerOf(node: FileTreeNode): EntityId {
    return node.type === 'component' ? node.nodeId : node.ownerId;
  }

  /** Sub-components, then the component's top-level folders; for a folder, its sub-folders. */
  children(node: FileTreeNode): readonly FileTreeNode[] {
    if (node.type === 'folder') {
      return (this.folders.get(node.ownerId)?.children(node.folderId) ?? []).map((f) => folderNode(node.ownerId, f.id));
    }
    const subs = this.bom.children(node.nodeId).map((n) => componentNode(n.id));
    const own = (this.folders.get(node.nodeId)?.children(null) ?? []).map((f) => folderNode(node.nodeId, f.id));
    return [...subs, ...own];
  }

  /** A component whose folders are still unknown may have some, so it can be opened. */
  hasChildren(node: FileTreeNode): boolean {
    if (node.type === 'component' && !this.loaded(node.nodeId)) return true;
    return this.children(node).length > 0;
  }

  /** From the product root down to the node, inclusive: components first, then the folders of the last component. */
  ancestry(node: FileTreeNode): readonly FileTreeNode[] {
    const owner = this.ownerOf(node);
    const out: FileTreeNode[] = this.bom.path(owner).map((n) => componentNode(n.id));
    if (node.type === 'folder') {
      for (const step of this.folders.get(owner)?.path(node.folderId) ?? []) out.push(folderNode(owner, step.id));
    }
    return out;
  }

  /**
   * Keys of the components (name or code) and loaded folders (name) under the root that contain the text, with their ancestors so the filtered
   * tree stays connected. Empty for an empty text.
   */
  matching(text: string, rootId: EntityId): Set<string> {
    const needle = text.trim().toLowerCase();
    const keep = new Set<string>();
    if (!needle) return keep;
    const keepWithAncestors = (node: FileTreeNode) => {
      for (const step of this.ancestry(node)) keep.add(fileNodeKey(step));
    };
    for (const component of [this.bom.node(rootId), ...this.bom.descendants(rootId)]) {
      if (!component) continue;
      if (component.code.toLowerCase().includes(needle) || component.name.toLowerCase().includes(needle)) keepWithAncestors(componentNode(component.id));
      for (const folder of this.folders.get(component.id)?.folders ?? []) {
        if (folder.name.toLowerCase().includes(needle)) keepWithAncestors(folderNode(component.id, folder.id));
      }
    }
    return keep;
  }
}
