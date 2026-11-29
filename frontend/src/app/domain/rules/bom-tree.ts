import { BomNode, EntityId } from '../models';

/**
 * Deepest product structure the screens walk. Real products stay far below it; a deeper (or looping)
 * tree from the server is cut here instead of overflowing the stack or freezing the page.
 */
export const MAX_BOM_DEPTH = 100;

/**
 * Read-only index over a recursive parent-child product structure.
 * Levels are derived from depth, up to {@link MAX_BOM_DEPTH}.
 */
export class BomTree {
  private readonly byId = new Map<EntityId, BomNode>();
  private readonly childMap = new Map<EntityId, BomNode[]>();
  private readonly pathCache = new Map<EntityId, readonly BomNode[]>();

  constructor(nodes: readonly BomNode[]) {
    for (const node of nodes) {
      this.byId.set(node.id, node);
    }
    for (const node of nodes) {
      if (node.parentId === null) continue;
      const siblings = this.childMap.get(node.parentId) ?? [];
      siblings.push(node);
      this.childMap.set(node.parentId, siblings);
    }
    for (const siblings of this.childMap.values()) {
      siblings.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
    }
  }

  node(id: EntityId): BomNode | undefined {
    return this.byId.get(id);
  }

  children(id: EntityId): readonly BomNode[] {
    return this.childMap.get(id) ?? [];
  }

  isLeaf(id: EntityId): boolean {
    return this.children(id).length === 0;
  }

  /**
   * Nodes from the root down to (and including) the given node.
   * A parent loop, or a chain deeper than {@link MAX_BOM_DEPTH}, stops the walk there.
   */
  path(id: EntityId): BomNode[] {
    const cached = this.pathCache.get(id);
    if (cached) return [...cached];
    const path: BomNode[] = [];
    const seen = new Set<EntityId>();
    let current = this.byId.get(id);
    while (current && !seen.has(current.id) && path.length <= MAX_BOM_DEPTH) {
      seen.add(current.id);
      path.push(current);
      current = current.parentId ? this.byId.get(current.parentId) : undefined;
    }
    path.reverse();
    this.pathCache.set(id, path);
    return [...path];
  }

  level(id: EntityId): number {
    return Math.max(0, this.path(id).length - 1);
  }

  /** All nodes below the given node, depth first: each node once, at most {@link MAX_BOM_DEPTH} levels down. */
  descendants(id: EntityId): BomNode[] {
    const result: BomNode[] = [];
    const seen = new Set<EntityId>([id]);
    const visit = (parentId: EntityId, depth: number) => {
      if (depth >= MAX_BOM_DEPTH) return;
      for (const child of this.children(parentId)) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        result.push(child);
        visit(child.id, depth + 1);
      }
    };
    visit(id, 0);
    return result;
  }

  /** Units of this node needed for one unit of the end product. */
  quantityPerEndProduct(id: EntityId): number {
    return this.path(id)
      .slice(1)
      .reduce((total, node) => total * node.quantity, 1);
  }

  depth(rootId: EntityId): number {
    return this.descendants(rootId).reduce((max, node) => Math.max(max, this.level(node.id)), 0);
  }
}
